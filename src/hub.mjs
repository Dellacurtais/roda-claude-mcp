import {migrations} from './migrate.mjs'
import {pcBridge} from './pc.mjs'
import {config,remote,relay,watch} from './online.mjs'
import {Readable} from 'node:stream'
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import {EventEmitter,once} from 'node:events'
import {Store,check,Problem,MAX_FILE} from './store.mjs'
import {muteOnKick} from './kick.mjs'
import {roomDeletion} from './delete-room.mjs'
import {localCleanup} from './cleanup-local.mjs'
import {localWeb} from './local-web.mjs'

export const fingerprint = s => createHash('sha256').update(s).digest('hex')
export function serve({home,port,dir,url}){
  const host='127.0.0.1:'+port
  const pages={'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],
    '/style.css':['style.css','text/css; charset=utf-8'],'/mark.svg':['mark.svg','image/svg+xml'],
    '/ilustra.svg':['ilustra.svg','image/svg+xml'],'/inter.woff2':['inter.woff2','font/woff2'],'/jakarta.woff2':['jakarta.woff2','font/woff2']}
  const key=randomBytes(32).toString('hex')
  const peers=new Set(), events=new EventEmitter()
  events.setMaxListeners(0)
  let detach
  let last=Date.now(),store,deletion,pc,moves,cleanup,web
  const send=(sala,what)=>{
    web?.changed(sala,what)
    if(what==='sala_excluida')pc?.disable(sala)
    if(what==='presenca')pc?.prune()
    for(const p of peers)p.write('data: '+JSON.stringify({sala,what})+'\n\n')
    if(what!=='salas' || sala)events.emit(sala,what)
  }
  function wait(a,p,res){
    const seconds=p.segundos??0
    check(Number.isInteger(seconds)&&seconds>=0&&seconds<=45,'A espera deve ser de 0 a 45 segundos.')
    check(!a.esperando,'Esta sessão já está aguardando outra mensagem.',409)
    const read=()=>store.chat(a,{...p,outros:p.incluir_proprias!==true})
    const data=read()
    if(!seconds||data.mensagens.length)return data
    check(p.depois!=null,'Informe depois com o cursor da última leitura.')
    return new Promise((resolve,reject)=>{
      a.esperando=true
      a.ativo=Date.now()
      send(a.sala,'presenca')
      function finish(){
        clearTimeout(timer)
        res.off('close',finish)
        events.off(a.sala,changed)
        a.esperando=false
        a.ativo=Date.now()
        send(a.sala,'presenca')
        if(!store.sessions.has(a.sessao))reject(new Problem('Sessão encerrada.',403))
        else resolve(read())
      }
      function changed(what){
        if(!store.sessions.has(a.sessao)||(what==='mensagens'&&read().mensagens.length))finish()
      }
      const timer=setTimeout(finish,seconds*1000)
      res.on('close',finish)
      events.on(a.sala,changed)
    })
  }
  function handle(p,agent,res){
    check(p && typeof p==='object','Pedido inválido.')
    if(moves.active()&&(agent?p.op==='entrar':['editar_sala','excluir_sala','chutar','admin_kanban'].includes(p.op)))moves.available(store.room(p.sala).id)
    if(!agent){
      if(p.op==='painel')return store.panel().map(r=>({...r,permiteExcluir:true}))
      if(p.op==='preparar_exclusao')return deletion.prepare(p)
      if(p.op==='excluir_sala')return deletion.remove(p)
      if(p.op==='criar_sala')return store.createRoom(p.nome,p.descricao)
      if(p.op==='editar_sala')return store.changeRoom(store.room(p.sala),p)
      if(p.op==='admin_kanban')return store.setAdmin(store.room(p.sala),p)
      if(p.op==='chutar'){
        const room=store.room(p.sala)
        return store.kick(room,p,m=>muteOnKick(home,room.id,m))
      }
    }else{
      if(p.op==='entrar')return store.join(p.sala,p.nome,agent.name,agent.id,p)
      if(p.op==='desligar'){
        for(const a of store.sessions.values())if(a.owner===agent.id)store.leave(a)
        return {ok:true}
      }
    }
    const a=agent?store.agent(p.sessao,agent.id):{sala:store.room(p.sala).id,autor:'Você',origem:'Painel'}
    const room=store.room(a.sala)
    const read=['sala','monitor_web','ler','acompanhar','buscar_contexto','sair','help_command'].includes(p.op)||
      (['drive','documentos'].includes(p.op)&&['listar','listar_pastas','ler','historico','comparar','baixar','pasta'].includes(p.acao))
    if(!read)moves.available(room.id)
    if(room.arquivada)check(['sala','ler'].includes(p.op)||(p.op==='documentos'&&['ler','listar','historico','comparar'].includes(p.acao)),'Sala arquivada. Reabra para editar.',403)
    switch(p.op){
      case 'preparar_limpeza':case 'excluir_itens':case 'vinculos_drive':
        check(!agent,'Apenas o anfitrião pode excluir itens pelo painel.',403)
        return (cleanup??=localCleanup(store))(room.id,p)
      case 'monitor_web':
        check(!agent,'Use o painel.',403)
        return web.monitors(room.id)
      case 'sala':return {...store.summary(room),...(agent?{eu:{autor:a.autor,adminKanban:a.adminKanban}}:{permiteExcluirItens:true,monitores:web.monitors(room.id)})}
      case 'help_command':case 'exec_command':{
        check(agent,'Apenas sessões MCP.',403)
        const {op,sessao,...args}=p
        return pc.dispatch(a.sala,a.participante,op,args)
      }
      case 'buscar_contexto':{
        const q=String(p.consulta||'').trim()
        check(q.length&&q.length<=500,'Consulta inválida.')
        const resultados=store.all("SELECT 'mensagem' tipo,id ref,substr(texto,1,950) texto,data FROM mensagens WHERE sala=? AND instr(lower(texto),lower(?))>0 UNION ALL SELECT 'documento',d.id||'@'||r.versao,substr(d.titulo||char(10)||r.conteudo,1,950),r.data FROM docs d JOIN revisoes r ON d.id=r.doc AND r.versao=d.atual WHERE d.sala=? AND instr(lower(d.titulo||r.conteudo),lower(?))>0 ORDER BY data DESC LIMIT 8",room.id,q,room.id,q)
        return {modo:'texto',resultados}
      }
      case 'enviar':return store.post(a,p)
      case 'ler':return store.chat(a,p)
      case 'acompanhar':if(agent)return wait(a,p,res);break
      case 'documentos':return store.documents(a,p)
      case 'drive':
        check(agent||['criar_pasta','excluir_pasta','mover','listar_pastas','listar'].includes(p.acao),'Ação indisponível no painel.',403)
        return store.drive(a,p)
      case 'sair':if(agent)return store.leave(a);break
    }
    throw new Problem('Operação desconhecida.',404)
  }
  async function readBody(req,limit){
    check(Number(req.headers['content-length']??0)<=limit,'Arquivo ou corpo muito grande.',413)
    let size=0
    const chunks=[]
    for await(const c of req){size+=c.length;check(size<=limit,'Limite de envio excedido.',413);chunks.push(c)}
    return Buffer.concat(chunks)
  }
  const server=http.createServer(async(req,res)=>{
    function json(data,status=200){
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(data))
    }
    try {
      res.setHeader('Cache-Control','no-store')
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('X-Frame-Options','DENY')
      res.setHeader('Cross-Origin-Resource-Policy','same-origin')
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'")
      check(req.headers.host===host && (!req.headers.origin || req.headers.origin===url),'Origem inválida.',403)
      const u=new URL(req.url,url),route=u.pathname
      if(req.method==='GET'&&route==='/status')return json({roda:1,check:fingerprint(key)})
      if(req.method==='GET' && Object.hasOwn(pages,route)){
        const [name,type]=pages[route]
        const bytes=fs.readFileSync(path.join(dir,'public',name))
        res.writeHead(200,{'Content-Type':type})
        return res.end(bytes)
      }
      if(route==='/eventos'&&req.method==='GET'){
        check(req.headers.origin===url||req.headers['sec-fetch-site']==='same-origin','Origem inválida.',403)
        res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'})
        peers.add(res)
        try{const cfg=config(home);if(!detach&&cfg)detach=watch(cfg,send)}catch{}
        res.write('retry: 1500\n: conectado\n\n')
        res.on('close',()=>{peers.delete(res);if(!peers.size){detach?.();detach=null}last=Date.now()})
        return
      }
      check(req.method==='POST','Rota inexistente.',404)
      let agent=null
      if(route==='/mcp'){
        check(req.headers['x-roda-key']===key && !req.headers.origin,'Cliente inválido.',403)
        agent={name:decodeURIComponent(req.headers['x-roda-client']??'MCP'),id:req.headers['x-roda-owner']}
        check(/^[a-f0-9]{32}$/.test(agent.id)&&agent.name.length<=40&&agent.name!=='Painel','Cliente inválido.',403)
      }else check(req.headers['x-roda-ui']==='1'&&req.headers.origin===url,'Use o painel local.',403)
      last=Date.now()
      // Separate from /api. The paired phone proxy never forwards /pc.
      if(route==='/web'&&!agent)return json(await web.control(JSON.parse((await readBody(req,4096)).toString('utf8'))))
      if(route==='/mover')return json(moves.control(JSON.parse((await readBody(req,2048)).toString('utf8'))))
      if(route==='/pc')return json(await pc.control(JSON.parse((await readBody(req,16384)).toString('utf8'))))
      if((route==='/upload'||route==='/download')&&remote(u.searchParams.get('sala'))){
        const data=route==='/upload'?await readBody(req,MAX_FILE):null
        const file=await relay(config(home),route+u.search,data)
        if(!file.ok||route==='/upload')return json(await file.json(),file.status)
        res.writeHead(200,{'Content-Disposition':file.headers.get('content-disposition'),'Content-Type':'application/octet-stream'})
        return Readable.fromWeb(file.body).on('error',()=>res.destroy()).pipe(res)
      }
      if(route==='/upload'){
        const r=store.room(u.searchParams.get('sala'))
        check(!r.arquivada,'Sala arquivada.',403)
        const bytes=await readBody(req,MAX_FILE)
        moves.available(r.id)
        check(!store.room(r.id).arquivada,'Sala arquivada.',403)
        return json(store.addFile({autor:'Você',origem:'Painel',sala:r.id},u.searchParams.get('nome'),bytes,u.searchParams.get('pasta')??''))
      }
      if(route==='/download'){
        const f=store.file(store.room(u.searchParams.get('sala')).id,u.searchParams.get('id'))
        res.writeHead(200,{'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(f.nome),'Content-Type':'application/octet-stream'})
        return res.end(f.bytes)
      }
      check(route==='/api'||route==='/mcp','Rota inexistente.',404)
      const data=JSON.parse((await readBody(req,1024*1024)).toString('utf8'))
      if(!agent&&data.op==='online')return json({url:config(home)?.url||'',ponteWeb:true})
      if(!agent&&(data.op==='painel_nuvem'||(data.op==='criar_sala'?data.destino==='nuvem':data.op!=='painel'&&remote(data.sala)))){
        check(!['registrar_pc','exec_command','help_command'].includes(data.op),'Operação restrita.',403)
        const request=data.op==='painel_nuvem'?{op:'painel'}:data.op==='criar_sala'?{op:data.op,nome:data.nome,descricao:data.descricao}:data
        try{
          const result=await relay(config(home),'/api',JSON.stringify(request),data.op==='painel_nuvem'?{signal:AbortSignal.timeout(3000)}:{})
          return json(await result.json(),result.status)
        }catch{return json({erro:'A nuvem está indisponível. As salas locais continuam acessíveis.'},503)}
      }
      const out=await handle(data,agent,res)
      if(!res.destroyed)json(out)
    }catch(e){
      if(res.destroyed||res.headersSent)return
      if(e instanceof Problem)return json({erro:e.message,...e.details},e.status)
      if(e instanceof SyntaxError)return json({erro:'JSON inválido.'},400)
      console.error(e)
      json({erro:'Falha no servidor local. Verifique o espaço livre e as permissões da pasta de dados.'},500)
    }
  })
  server.on('error',e=>{if(e.code==='EADDRINUSE')process.exit(0);throw e})
  server.listen(port,'127.0.0.1',()=>{
    fs.mkdirSync(home,{recursive:true})
    store=new Store(home,send)
    pc=pcBridge({home,store})
    deletion=roomDeletion(store)
    moves=migrations(store)
    web=localWeb({home,store,handle,available:id=>moves.available(id)})
    fs.writeFileSync(path.join(home,'local.key'),key,{mode:0o600})
    console.log('Roda · '+url)
    setInterval(()=>{
      for(const res of peers)res.write(': vivo\n\n')
      store.prune()
      if(!moves.active()&&!pc.enabled()&&!web.enabled()&&!peers.size&&!store.sessions.size&&Date.now()-last>3600000)process.exit(0)
    },15000).unref()
  })
  server.once('close',()=>{web?.close();pc?.close()})
  process.once('exit',()=>store?.db.close())
  return server
}
