import {transfer} from './import.js'
import {deletedCards} from '../src/cleanup.js'
import {cleanupItems} from './cleanup.js'
import {computer} from './pc.js'
import {localChannel} from './local-rooms.js'
import {WebCalls,webRooms,isWeb} from './web-wake.js'
import {watching} from '../src/web-monitor.js'
import {callName} from '../src/wake-mentions.js'
import {DurableObject} from 'cloudflare:workers'
import {Db,check,host,digest,uid,update,line,name,failure,Problem,webApp,webForLink,webName} from './base.js'
import {account,allowKey,visibleRoom,roomView,roomPeople,manager} from './accounts.js'
import {kanban,post} from './kanban.js'
import {documents,docs} from './docs.js'
import {files,folders,add,drive} from './drive.js'
import {indexPending,search,cleanup} from './memory.js'

async function chat(d,a,p){
  const after=p.depois??0,before=p.antes??Number.MAX_SAFE_INTEGER,limit=p.limite??60,asc=p.depois!=null
  check([after,before,limit].every(Number.isSafeInteger)&&after>=0&&before>0&&limit>=1&&limit<=100,'Cursor ou limite inválido.')
  const rows=await d.all(`SELECT m.*,CASE WHEN m.tipo='texto' THEN m.ref END chamar,p.autor citado_autor,substr(p.texto,1,180) citado FROM mensagens m
    LEFT JOIN mensagens p ON p.id=m.resposta AND m.sala=p.sala WHERE m.sala=? AND m.id>? AND m.id<? AND (? OR m.autor<>?)
    ORDER BY m.id `+(asc?'ASC':'DESC')+' LIMIT ?',a.sala,after,before,Number(p.op!=='acompanhar'||!!p.incluir_proprias),a.autor,limit+1)
  const mais=rows.length>limit
  if(mais)rows.pop()
  if(!asc)rows.reverse()
  const cursor=asc&&!mais?(await d.one('SELECT coalesce(max(id),0) n FROM mensagens WHERE sala=?',a.sala)).n:rows.at(-1)?.id??after
  return {mensagens:rows,cursor,mais}
}

export class Sala extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.d=new Db(env)
    this.pc=computer(ctx,this.d)
    this.bridge=localChannel(ctx,this.d)
    this.tail=Promise.resolve()
    this.waiting=new Map()
    this.local=ctx.storage.sql
    this.local.exec('CREATE TABLE IF NOT EXISTS confirmacao(hash TEXT PRIMARY KEY,seq INTEGER,ate INTEGER)')
    this.local.exec('CREATE TABLE IF NOT EXISTS confirmar_itens(chave TEXT PRIMARY KEY,assinatura TEXT,ate INTEGER)')
    this.local.exec('CREATE TABLE IF NOT EXISTS recibo_web(acesso TEXT PRIMARY KEY,sessao TEXT,convite TEXT,data INTEGER)')
    this.calls=new WebCalls(this.local)
  }
  // Only the per-room mutation/read phase is serialized. Never hold a turn
  // during long polling, AI inference, file streaming or a WebSocket lifetime.
  turn(fn){
    const task=this.tail.then(fn)
    this.tail=task.catch(()=>{})
    return task
  }
  // A deletion can arrive while the embedding request is in flight. Only
  // release DO storage after a pass that *started* with the room deleted.
  async alarm(){
    const id=await this.ctx.storage.get('room')
    if(!id)return
    try{
      if(!await this.d.one('SELECT id FROM salas WHERE id=?',id)){
        if(await cleanup(this.d,id))return this.ctx.storage.setAlarm(Date.now()+2500)
        await this.ctx.storage.deleteAll()
        return
      }
      const remaining=await cleanup(this.d,id)
      const more=await indexPending(this.d,id)
      if(remaining||more||!await this.d.one('SELECT id FROM salas WHERE id=?',id))
        await this.ctx.storage.setAlarm(Date.now()+2500)
    }catch(e){
      console.warn('Nova tentativa de manutenção da sala')
      await this.ctx.storage.setAlarm(Date.now()+60000)
    }
  }
  async resumeCleanup(id){
    if(!await this.d.one('SELECT id FROM limpeza WHERE substr(id,1,?)=? LIMIT 1',id.length+1,id+'/'))return
    await this.schedule(id)
  }
  async schedule(id){
    if(!this.env.MEMORY&&!(await this.d.one('SELECT id FROM limpeza WHERE substr(id,1,?)=? LIMIT 1',id.length+1,id+'/')))return
    await this.ctx.storage.put('room',id)
    if(!(await this.ctx.storage.getAlarm()))await this.ctx.storage.setAlarm(Date.now()+1300)
  }
  // A separate host feed carries invalidations only. All data is read with a
  // fresh credential check, even after hibernation.
  async fetch(req){
    if(req.headers.get('upgrade')?.toLowerCase()!=='websocket')return new Response(null,{status:426})
    const [client,server]=Object.values(new WebSocketPair())
    if(new URL(req.url).pathname==='/sala-local')this.bridge.attach(server,req.headers.get('x-roda-grant'))
    else if(new URL(req.url).pathname==='/pc')this.pc.attach(server)
    else this.ctx.acceptWebSocket(server)
    return new Response(null,{status:101,webSocket:client})
  }
  callLocal(...args){return this.bridge.call(...args)}
  webSocketClose(ws){this.bridge.close(ws);this.pc.close(ws);if(ws.readyState<2)ws.close(1000,'Fim')}
  webSocketError(ws){this.bridge.close(ws);this.pc.close(ws)}
  webSocketMessage(ws,data){if(this.bridge.owns(ws))this.bridge.message(ws,data);else this.pc.message(ws,data)}
  signal(sala,what){
    for(const ws of this.ctx.getWebSockets()){
      // Never broadcast room IDs, names or account activity across tenants.
      try{ws.send('{"what":"atualizar"}')}catch{ws.close(1011,'Reconectar')}
    }
  }
  notify(id,what){
    this.ctx.waitUntil(this.env.ROOM.getByName('painel').signal(id,what).catch(()=>{}))
    if(what!=='presenca')for(const entry of this.waiting.values())entry.resolve()
  }
  // The panel DO serializes replacement against revocation. Only the version
  // actually displayed to the host may be replaced. Keep room bans on renewal.
  async connectById(key,previous,app,who){
    const provider=webApp(app,who),webById=provider.id
    return this.turn(async()=>{
      const u=await account(this.d,who)
      if(!u)return {ok:false,message:'Conta sem acesso.'}
      const name=webName(provider,u)
      const d=this.d,old=await d.one('SELECT data FROM acessos WHERE id=? AND sala IS NULL',webById)
      if((old?.data??0)!==previous)
        return {ok:false,message:'A conexão mudou. Reinicie a autorização pelo aplicativo para conferir o acesso.'}
      const now=Math.max(Date.now(),previous+1)
      if(old){
        await d.batch([
          d.sql('UPDATE acessos SET chave=?,data=? WHERE id=? AND sala IS NULL AND conta=?',key,now,webById,who),
          d.sql('UPDATE agentes SET sessao=NULL,adminKanban=0 WHERE acesso=?',webById)
        ])
      }else{
        await d.run('INSERT INTO acessos(chave,id,sala,nome,data,conta) VALUES(?,?,NULL,?,?,?)',key,webById,name,now,who)
      }
      this.signal(null,'presenca')
      return {ok:true}
    })
  }
  async disconnectById(previous,app,who){
    const {id:webById}=webApp(app,who)
    return this.turn(async()=>{
      const gone=await this.d.one('DELETE FROM acessos WHERE id=? AND sala IS NULL AND data=? RETURNING id',webById,previous)
      if(gone)this.signal(null,'presenca')
      return {ok:!!gone}
    })
  }
  // Replace the previous web identity atomically, including any temporary
  // session and Kanban rights. Other agents keep their own credentials.
  async connectWeb(id,key,replace,app,who){
    const provider=webApp(app,who)
    return this.turn(async()=>{
      const d=this.d,link=provider.prefix+id
      const u=await account(d,who)
      if(!u||(await visibleRoom(d,id,u))?.arquivada!==0)
        return {ok:false,message:'Esta sala já não está disponível.'}
      const agentName=webName(provider,u)
      if(!replace&&await d.one('SELECT id FROM acessos WHERE sala=? AND id=?',id,link))
        return {ok:false,message:'Esta sala recebeu uma conexão do '+provider.title+'. Reinicie a autorização para substituí-la.'}
      if(await d.one("SELECT participante FROM agentes WHERE sala=? AND apelido=? AND acesso<>?",id,agentName.toLowerCase(),link))
        return {ok:false,message:'Já existe outro agente chamado '+agentName+'. Confira os agentes da sala.'}
      await d.batch([d.sql('DELETE FROM acessos WHERE id=? AND sala=?',link,id),
        d.sql('INSERT INTO acessos(chave,id,sala,nome,data,conta) VALUES(?,?,?,?,?,?)',key,link,id,agentName,Date.now(),who),update(d,id)])
      this.notify(id,'presenca')
      return {ok:true}
    })
  }
  async members(id,viewer,monitores=[]){
    const signals=this.calls.signals(),cutoff=Date.now()-8*3600000
    const rows=await this.d.all(`SELECT a.participante,a.autor,a.ativo,a.adminKanban,k.nome origem,a.acesso,a.sala,k.conta,k.data FROM agentes a
      JOIN acessos k ON k.id=a.acesso WHERE a.sala=? AND a.sessao IS NOT NULL AND a.expulso=0
      AND (a.ativo>? OR a.participante IN (SELECT value FROM json_each(?))) ORDER BY a.rowid`,id,cutoff,JSON.stringify([...signals.keys()]))
    const people=[]
    for(const row of rows){
      const {participante,autor,ativo,origem,adminKanban}=row
      const current=signals.get(participante)
      const monitor=current?.acesso===row.data?{state:current.estado,at:current.visto}:null
      if(ativo<=cutoff&&!watching(monitor))continue
      if(viewer&&row.conta===viewer.id&&isWeb(row))monitores.push({participante,...monitor})
      people.push({participante,autor,ativo,origem,adminKanban:!!adminKanban,esperando:this.waiting.has(participante)})
    }
    return people
  }
  async summary(r,a){
    const monitores=[]
    const [participantes,documentos,arquivos,pastas]=await Promise.all([this.members(r.id,a.viewer,monitores),docs(this.d,r.id),files(this.d,r.id),folders(this.d,r.id)])
    const {dono,...publicRoom}=r
    return {sala:a.viewer?roomView(r,a.viewer):publicRoom,participantes,documentos,arquivos,pastas,presenca:2,
      ...(a.viewer?{monitores,permiteExcluirItens:manager(a.viewer,r),cartoesExcluidos:(await this.d.all(deletedCards,r.id)).map(row=>row.ref)}:{}),
      pessoas:await roomPeople(this.d,r.id),eu:{autor:a.autor,adminKanban:!!a.adminKanban}}
  }
  async agent(r,key,p){
    const d=this.d,id=r.id
    const access=await d.one('SELECT id,nome,conta FROM acessos WHERE chave=? AND (sala=? OR sala IS NULL)',key,id)
    check(await allowKey(d,access,id),'Sala não encontrada.',404)
    const row=await d.one('SELECT * FROM agentes WHERE acesso=? AND sala=?',access.id,id)
    check(!row?.expulso,'O anfitrião encerrou este acesso. Solicite autorização.',403)
    const now=Date.now(),joining=['entrar','recuperar'].includes(p.op)
    if(joining){
      check(!r.arquivada,'Sala arquivada.',403)
      const autor=row?.autor||name(p.nome||access.nome)
      if(row&&p.nome)check(name(p.nome).toLowerCase()===autor.toLowerCase(),'Esta chave já representa @'+autor+'. Use outra chave para outra identidade.',409)
      if(p.sessao)check(row?.sessao===p.sessao,'Sessão inválida. Para recuperar use a mesma chave e o ID da sala.',403)
      const existing=await d.one('SELECT acesso FROM agentes WHERE sala=? AND apelido=?',id,autor.toLowerCase())
      const web=webForLink(access.id)
      if(web&&existing?.acesso===web.prefix+id)
        throw new Problem('Esta sala já usa uma conexão exclusiva do '+web.title+'. Peça ao anfitrião para revogá-la em Gerenciar chaves MCP antes de entrar por ID.',409)
      check(!existing||existing.acesso===access.id,'Nome ocupado. Use a credencial original ou outro nome.',409)
      const active=row?.sessao&&row.ativo>now-8*3600000
      const sessao=active?row.sessao:id+'.'+uid(24)
      await d.batch([d.sql(`INSERT INTO agentes(sala,acesso,participante,autor,apelido,ativo,sessao,adminKanban) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(sala,acesso) DO UPDATE SET ativo=excluded.ativo,sessao=excluded.sessao,adminKanban=excluded.adminKanban`,
        id,access.id,row?.participante||uid(16),autor,autor.toLowerCase(),now,sessao,active?row.adminKanban:0),update(d,id)])
      this.notify(id,'presenca')
      const {participante}=await d.one('SELECT participante FROM agentes WHERE sala=? AND acesso=?',id,access.id)
      if(p.convite)this.local.exec('INSERT OR REPLACE INTO recibo_web VALUES(?,?,?,?)',access.id,digest(sessao),p.convite,now)
      return {sala:id,autor,sessao,participante,acesso:access.id,conta:access.conta,origem:access.nome,retomada:!!row,adminKanban:active&&!!row.adminKanban}
    }
    check(row?.sessao&&row.sessao===p.sessao&&row.ativo>now-8*3600000,'Sessão encerrada. Use recuperar.',403)
    if(now-row.ativo>15000)await d.run('UPDATE agentes SET ativo=? WHERE sala=? AND acesso=?',now,id,access.id)
    return {...row,origem:access.nome,conta:access.conta}
  }
  async admin(r,p,viewer){
    const d=this.d,id=r.id
    if(p.op==='editar_sala'){
      const ops=[update(d,id)]
      if(p.arquivada!=null){
        check(typeof p.arquivada==='boolean','Estado inválido.')
        ops.push(d.sql('UPDATE salas SET arquivada=? WHERE id=?',Number(p.arquivada),id))
        if(p.arquivada)ops.push(d.sql('UPDATE agentes SET sessao=NULL,adminKanban=0 WHERE sala=?',id))
      }else ops.push(d.sql('UPDATE salas SET nome=?,descricao=? WHERE id=?',line(p.nome,'Nome',50),line(p.descricao??'','Objetivo',220,true),id))
      await d.batch(ops)
      if(p.arquivada)this.local.exec('DELETE FROM chamada_web')
      return d.one('SELECT * FROM salas WHERE id=?',id)
    }
    if(p.op==='admin_kanban'||p.op==='chutar'){
      const m=(await this.members(id)).find(m=>m.participante===p.participante)
      check(m&&m.autor===p.autor,'A participação mudou.',409)
      const kick=p.op==='chutar'
      if(kick)check(m.ativo===p.ativo&&m.esperando===p.esperando,'A presença mudou. Confira e tente de novo.',409)
      else check(typeof p.conceder==='boolean'&&p.conceder!==m.adminKanban,'Permissão alterada.',409)
      const op=kick?d.sql('UPDATE agentes SET sessao=NULL,adminKanban=0,expulso=1 WHERE participante=?',m.participante):d.sql('UPDATE agentes SET adminKanban=? WHERE participante=?',Number(p.conceder),m.participante)
      await d.batch([op,update(d,id)])
      if(kick)this.calls.clearAgent(m.participante)
      return {ok:true,autor:m.autor,adminKanban:!kick&&p.conceder}
    }
    if(p.op==='credencial'){
      check(!r.arquivada,'Sala arquivada.')
      const chave='roda_'+uid(32),nome=name(p.nome)
      await d.batch([d.sql('INSERT INTO acessos(chave,id,sala,nome,data,conta) VALUES(?,?,?,?,?,?)',digest(chave),uid(),id,nome,Date.now(),viewer.id),update(d,id)])
      return {chave,nome}
    }
    if(p.op==='chaves')return d.all(`SELECT k.id,k.nome,k.data,a.autor,a.expulso,k.sala IS NULL dispositivo,
      (k.id LIKE 'web-por-id%' OR k.id LIKE 'gemini-por-id%' OR k.id LIKE 'claude-por-id%') porId
      FROM acessos k LEFT JOIN agentes a ON a.acesso=k.id AND a.sala=?
      WHERE (k.sala=? OR (k.sala IS NULL AND (a.sala=? OR k.id IN (?,?,?)))) AND (k.conta=? OR ?=1)`,
      id,id,id,webApp('chatgpt',viewer.id).id,webApp('gemini',viewer.id).id,webApp('claude',viewer.id).id,viewer.id,Number(manager(viewer,r)))
    if(p.op==='revogar'){
      const row=await d.one('SELECT sala,conta,nome FROM acessos WHERE id=? AND (sala=? OR sala IS NULL)',String(p.id),id)
      check(row,'Chave inválida.')
      check(row.conta===viewer.id||manager(viewer,r)&&
        (row.sala===id||await d.one('SELECT 1 FROM agentes WHERE sala=? AND acesso=?',id,p.id)),'Acesso restrito.',403)
      check(!p.liberar||manager(viewer,r),'Peça ao responsável pela sala para desbloquear o agente.',403)
      const web=webForLink(p.id)
      if(web){
        const webById=web.id
        // A room can be blocked before the first join. The placeholder never
        // appears as a member and cannot conflict with a real agent name.
        const change=p.liberar?
          d.sql('DELETE FROM agentes WHERE sala=? AND acesso=? AND expulso=1',id,webById):
          d.sql(`INSERT INTO agentes(sala,acesso,participante,autor,apelido,ativo,expulso)
            VALUES(?,?,?,?,?,0,1)
            ON CONFLICT(sala,acesso) DO UPDATE SET expulso=1,sessao=NULL,adminKanban=0`,id,webById,uid(16),row.nome,'!'+webById)
        await d.batch([change,update(d,id)])
        return {ok:true}
      }
      await d.batch([row.sala?d.sql('DELETE FROM acessos WHERE id=? AND sala=?',p.id,id):
        d.sql('UPDATE agentes SET expulso=?,sessao=NULL,adminKanban=0 WHERE sala=? AND acesso=?',Number(!p.liberar),id,p.id),update(d,id)])
      return {ok:true}
    }
    if(p.op==='preparar_exclusao'){
      const token=uid(24)
      this.local.exec('DELETE FROM confirmacao WHERE ate<?',Date.now())
      this.local.exec('INSERT INTO confirmacao VALUES(?,?,?)',digest(token),r.seq,Date.now()+300000)
      const info=await d.one(`SELECT (SELECT count(*) FROM mensagens WHERE sala=?) mensagens,
        (SELECT count(*) FROM docs WHERE sala=?) documentos,(SELECT count(*) FROM revisoes v JOIN docs d ON d.id=v.doc WHERE d.sala=?) revisoes,
        (SELECT count(*) FROM cartoes WHERE sala=?) cartoes,count(*) arquivos,coalesce(sum(tamanho),0) tamanho FROM arquivos WHERE sala=?`,id,id,id,id,id)
      return {token,id,nome:r.nome,...info,agentes:(await this.members(id)).length}
    }
    if(p.op==='excluir_sala'){
      const t=this.local.exec('SELECT * FROM confirmacao WHERE hash=?',digest(String(p.token))).toArray()[0]
      check(t&&t.ate>Date.now()&&t.seq===r.seq,'A sala mudou ou a confirmação expirou.',409)
      check(String(p.confirmacao).trim().normalize('NFC')===r.nome,'Digite o nome exato.')
      await this.ctx.storage.put('room',id)
      await this.ctx.storage.setAlarm(Date.now()+3000)
      await d.batch([d.sql("INSERT INTO limpeza SELECT sala||'/'||id,'arquivo' FROM arquivos WHERE sala=?",id),
        d.sql("INSERT INTO limpeza SELECT sala||'/'||id,'vetor' FROM memoria WHERE sala=?",id),d.sql('DELETE FROM salas WHERE id=?',id)])
      await this.ctx.storage.setAlarm(Date.now()+1500)
      this.local.exec('DELETE FROM confirmacao')
      return {excluida:id}
    }
    throw new Problem('Operação desconhecida.',404)
  }
  async handle(id,key,p,who){
    const d=this.d,viewer=key===null?await account(d,who):null
    const r=key===null?viewer&&await visibleRoom(d,id,viewer):await d.one('SELECT * FROM salas WHERE id=?',id)
    check(r,'Sala não encontrada.',404)
    if(p.op==='despertar_web'){
      check(viewer,'Use o painel.',403)
      return this.calls.check(d,this.waiting,viewer,p)
    }
    if(p.op==='monitor_web'){
      check(viewer,'Use o painel.',403)
      const monitores=[]
      await this.members(id,viewer,monitores)
      return monitores
    }
    if(p.op==='convite_web'){
      const provider=viewer&&typeof p.app==='string'&&webApp(p.app,viewer.id)
      check(provider&&!r.arquivada,'Use o painel em uma sala ativa.',403)
      const row=await d.one(`SELECT k.id,a.sessao,a.expulso FROM acessos k LEFT JOIN agentes a ON k.id=a.acesso AND a.sala=?
        WHERE k.conta=? AND ((k.id=? AND k.sala IS NULL) OR (k.id=? AND k.sala=?)) ORDER BY k.sala IS NULL LIMIT 1`,
        id,viewer.id,provider.id,provider.prefix+id,id)
      check(row&&!row.expulso,'Conecte o '+provider.title+' ao MCP Roda e confira o acesso à sala.',403)
      const receipt=row.sessao&&this.local.exec('SELECT 1 FROM recibo_web WHERE acesso=? AND sessao=? AND convite=?',
        row.id,digest(row.sessao),String(p.convite)).toArray()[0]
      return {disponivel:true,agente:receipt?(await webRooms(d,viewer,p.app)).salas.find(x=>x.sala===id)||null:null}
    }
    if(p.op==='repasses_web'){
      check(viewer&&!r.arquivada,'Use o painel em uma sala ativa.',403)
      return this.calls.settings(viewer.id,p.ativo)
    }
    const a=key===null?{...host(id),viewer,autor:viewer.login,adminKanban:manager(viewer,r)}:await this.agent(r,key,p)
    if(viewer&&!manager(viewer,r))check(['sala','ler','enviar','acompanhar','kanban','documentos','drive','upload','buscar_contexto','chaves','revogar'].includes(p.op),'Apenas o responsável gerencia a sala.',403)
    if(!a.host&&['entrar','recuperar'].includes(p.op)){
      const latest=this.calls.received(a,p,await chat(d,a,{depois:p.depois,limite:20}))
      return {...await this.summary(r,a),...latest,sessao:a.sessao,seu_nome:a.autor,retomada:a.retomada,
        kanban:'Use kanban listar. Para editar, envie base do cartão. Na criação use 0.',despertar:'Use chamar em enviar ou ao comentar para pedir ação. Menções de agentes não despertam. Atribuições e revisões já têm destinatário. Não repasse avisos nem inicie ciclos.'}
    }
    const read=['sala','ler','acompanhar','buscar_contexto','chaves','preparar_exclusao'].includes(p.op)||
      (['documentos','kanban','drive'].includes(p.op)&&['listar','listar_pastas','ler','historico','comparar'].includes(p.acao))
    check(!r.arquivada||read||['editar_sala','excluir_sala'].includes(p.op),'Sala arquivada.',403)
    if(p.chamar!=null){
      check(p.op==='enviar'||p.op==='kanban'&&p.acao==='comentar','Use chamar apenas em enviar ou ao comentar. Atribuições e revisões já têm destinatário.')
      const agents=await d.all('SELECT autor FROM agentes WHERE sala=? AND sessao IS NOT NULL AND expulso=0',id)
      const chamar=callName(p.chamar,a.autor,agents.map(m=>m.autor))
      check(chamar,'Escolha um único outro agente desta sala para chamar.')
      p={...p,chamar}
    }
    let out
    switch(p.op){
      case 'vinculos_drive':case 'preparar_limpeza':case 'excluir_itens':
        check(viewer&&manager(viewer,r),'Apenas o responsável pode excluir itens pelo painel.',403)
        out=await cleanupItems(this,a,p)
        if(p.op!=='excluir_itens')return out
        break
      case 'validar':return {ok:true}
      case 'sala':return this.summary(r,a)
      case 'ler':case 'acompanhar':return this.calls.received(a,p,await chat(d,a,p))
      case 'buscar_contexto':return {search:true}
      case 'enviar':out=await post(d,a,p);break
      case 'kanban':out=await kanban(d,r,a,p);break
      case 'documentos':out=await documents(d,a,p);break
      case 'drive':out=await drive(d,a,p);break
      case 'sair':
        check(!a.host,'Ação de agente.')
        await d.batch([d.sql('UPDATE agentes SET sessao=NULL,adminKanban=0 WHERE participante=?',a.participante),update(d,id)])
        this.calls.clearAgent(a.participante)
        out={saiu:a.autor};break
      case 'upload':
        check(p.trusted,'Envio inválido.',403)
        out=await add(d,a,p.file);break
      default:check(a.host,'Restrito ao anfitrião.',403);out=await this.admin(r,p,viewer)
    }
    if(read&&p.op==='kanban'&&p.acao==='listar')this.calls.received(a,p,out)
    if(!read){
      if((p.op==='enviar'||p.op==='kanban')&&out.mensagem){
        // Failure of the optional notifier must never retry an existing post.
        try{await this.calls.record(d,this.waiting,a,p,out)}
        catch{console.warn('Aviso não registrado para o evento',out.mensagem)}
      }
      this.notify(id,p.op==='excluir_sala'?'sala_excluida':'mensagens')
      if(['documentos','drive','upload','kanban','enviar'].includes(p.op))this.ctx.waitUntil(this.schedule(id))
    }
    return out
  }
  async transfer(p){
    try{return {body:await this.turn(()=>transfer(this.d,p))}}
    catch(e){return failure(e)}
  }
  async invoke(id,key,p,who){
    try{
      if(p.op==='help_command'||p.op==='exec_command')return {body:await this.pc.call(id,key,p)}
      let pause,participant
      const first=await this.turn(async()=>{
        const data=await this.handle(id,key,p,who)
        if(p.op==='acompanhar'&&key&&p.segundos&&!data.mensagens.length){
          check(p.depois!=null&&Number.isInteger(p.segundos)&&p.segundos>0&&p.segundos<=45,'Informe cursor e espera de 1 a 45 segundos.')
          participant=(await this.d.one('SELECT participante FROM agentes WHERE sessao=? AND sala=?',p.sessao,id)).participante
          check(!this.waiting.has(participant),'Esta sessão já está em espera.',409)
          pause=new Promise(resolve=>{
            const timer=setTimeout(resolve,p.segundos*1000)
            this.waiting.set(participant,{resolve:()=>{clearTimeout(timer);resolve()}})
          })
          this.notify(id,'presenca')
        }
        return data
      })
      if(pause){
        await pause
        return {body:await this.turn(async()=>{
          try{return await this.handle(id,key,p,who)}
          finally{this.waiting.delete(participant);this.notify(id,'presenca')}
        })}
      }
      if(first.search&&p.op==='buscar_contexto')return {body:await search(this.d,id,p)}
      return {body:first}
    }catch(e){return failure(e)}
  }
}
