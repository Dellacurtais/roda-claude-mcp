import {driveList,folderList,placeFile,destination,organize,changes} from './folders.js'
import { DatabaseSync } from 'node:sqlite'
import {deletedCards} from './cleanup.js'
import {callName,mentionTarget} from './wake-mentions.js'
import {boundNames} from './bound-names.mjs'
import {watching} from './web-monitor.js'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { diffLines } from 'diff'
import path from 'node:path'
import fs from 'node:fs'
import {parse as parseCards,title as boardTitle,validateCard,rev,prerequisite,attachments,related} from './cards.js'

export const MAX_FILE = 50 * 1024 * 1024
export class Problem extends Error {
  constructor(message, status = 400, details = {}) { super(message); this.status = status; this.details = details }
}
export function check(ok, msg, code, details) { if (!ok) throw new Problem(msg, code, details) }
const text = (s, name, max, optional = false) => {
  check(typeof s === 'string' && (optional || s.trim().length > 0) && s.length <= max && !s.includes('\0'), name + ' inválido. Limite de ' + max + ' caracteres.')
  return s.replace(/\r\n?/g, '\n')
}
const line = (s, name, max, optional) => text(s, name, max, optional).trim().replace(/\s+/g,' ')
const pos = v => { check(Number.isSafeInteger(v) && v > 0,'Informe um número inteiro positivo.'); return v }
const uid = () => randomBytes(8).toString('hex')
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function newCode(){
  const str = Array.from(randomBytes(10), b => ABC[b % ABC.length]).join('')
  return str.slice(0,5)+'-'+str.slice(5)
}
const normalize = s => String(s??'').replace(/[\s-]/g,'').toUpperCase().replace(/^(.{5})(.+)$/,'$1-$2')
const types = ['Spec','Plano','Requisitos','Nota']
export function fileName(s) {
  const name = line(s, 'Nome do arquivo', 140)
  check(!/[<>:"/\\|?*\x00-\x1f\u202A-\u202E\u2066-\u2069]/.test(name) && !/[. ]$/.test(name)
    && !/^(?:nul|prn|con|aux|com\d|lpt\d)(?:\.|$)/i.test(name),'Nome de arquivo inválido. Use só o nome, sem pastas.')
  return name
}
const sqlDoc = 'SELECT d.id,d.titulo,d.tipo,r.versao,r.autor,r.data,r.resumo,r.hash,r.pai FROM docs d JOIN revisoes r ON d.id=r.doc AND d.atual=r.versao'
const sqlChat = "SELECT m.id,m.autor,m.origem,m.texto,m.data,m.tipo,m.ref,m.versao,m.resposta,CASE WHEN m.tipo='texto' THEN m.ref END AS chamar,p.autor AS citado_autor,substr(p.texto,1,180) AS citado FROM mensagens m LEFT JOIN mensagens p ON m.resposta=p.id"
const sqlDrive = driveList
export class Store {
  constructor(home, notify){
    this.home=home
    this.db=new DatabaseSync(path.join(home,'roda.sqlite'))
    this.notify=notify
    this.sessions=new Map()
    const firstLaunch=!this.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='salas'")
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS salas(id TEXT PRIMARY KEY, nome TEXT NOT NULL, descricao TEXT NOT NULL, criada INTEGER, arquivada INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS mensagens(id INTEGER PRIMARY KEY AUTOINCREMENT, sala TEXT REFERENCES salas, autor TEXT, origem TEXT, texto TEXT, data INTEGER, tipo TEXT, ref TEXT, versao INTEGER, resposta INTEGER REFERENCES mensagens);
      CREATE INDEX IF NOT EXISTS chat ON mensagens(sala,id);
      CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, sala TEXT REFERENCES salas, tipo TEXT, titulo TEXT, atual INTEGER);
      CREATE INDEX IF NOT EXISTS doc_sala ON docs(sala);
      CREATE TABLE IF NOT EXISTS revisoes(doc TEXT REFERENCES docs, versao INTEGER, conteudo TEXT, autor TEXT, data INTEGER, resumo TEXT, hash TEXT, pai TEXT, PRIMARY KEY(doc,versao));
      CREATE TABLE IF NOT EXISTS arquivos(id TEXT PRIMARY KEY,sala TEXT REFERENCES salas,nome TEXT,tamanho INTEGER,autor TEXT,data INTEGER,sha256 TEXT,bytes BLOB);
      CREATE INDEX IF NOT EXISTS drive_sala ON arquivos(sala);
      CREATE TABLE IF NOT EXISTS pastas(sala TEXT NOT NULL REFERENCES salas ON DELETE CASCADE,caminho TEXT NOT NULL,PRIMARY KEY(sala,caminho));
      CREATE TABLE IF NOT EXISTS localizacoes(sala TEXT NOT NULL,arquivo TEXT PRIMARY KEY REFERENCES arquivos ON DELETE CASCADE,pasta TEXT NOT NULL,
        FOREIGN KEY(sala,pasta) REFERENCES pastas(sala,caminho) ON DELETE CASCADE);
      CREATE INDEX IF NOT EXISTS por_pasta ON localizacoes(sala,pasta);
      CREATE TABLE IF NOT EXISTS transferidas(sala TEXT PRIMARY KEY REFERENCES salas ON DELETE CASCADE,destino TEXT NOT NULL);`)
    if(firstLaunch)this.createRoom('Geral','')
  }
  one(sql,...args){ return this.db.prepare(sql).get(...args) }
  all(sql,...args){ return this.db.prepare(sql).all(...args) }
  run(sql,...args){ return this.db.prepare(sql).run(...args) }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {const data=fn(); this.db.exec('COMMIT'); return data}
    catch(e){this.db.exec('ROLLBACK');throw e}
  }
  createRoom(nome,descricao=''){
    const id=newCode()
    this.run('INSERT INTO salas(id,nome,descricao,criada) VALUES(?,?,?,?)',id,line(nome,'Nome',50),line(descricao,'Objetivo',220,true),Date.now())
    this.notify(id,'salas')
    return this.room(id)
  }
  room(code) {
    const r=this.one('SELECT * FROM salas WHERE id=?',normalize(code))
    check(r,'Sala não encontrada. Confira o ID.',404)
    return r
  }
  panel(){
    return this.all(`SELECT s.*,(SELECT destino FROM transferidas WHERE sala=s.id) AS destinoNuvem,coalesce((SELECT max(id) FROM mensagens WHERE sala=s.id),0) AS ultima,
      (SELECT count(*) FROM docs WHERE sala=s.id) AS docs,(SELECT count(*) FROM arquivos WHERE sala=s.id) AS arquivos
      FROM salas s ORDER BY s.criada`)
  }
  changeRoom(s,p){
    if(p.arquivada!=null){
      check(typeof p.arquivada==='boolean','Estado inválido.')
      this.run('UPDATE salas SET arquivada=? WHERE id=?',Number(p.arquivada),s.id)
      if(p.arquivada) for(const a of this.sessions.values()) if(a.sala===s.id) this.leave(a)
    }else this.run('UPDATE salas SET nome=?,descricao=? WHERE id=?',line(p.nome,'Nome',50),line(p.descricao??'','Objetivo',220,true),s.id)
    this.notify(s.id,'salas')
    return this.room(s.id)
  }
  prune(){
    const now=Date.now()
    for(const a of this.sessions.values()){
      if(now-a.ativo>8*3600000){
        if(!watching(a.monitor)){this.leave(a);continue}
        // A verified browser can keep its listener, never an idle admin role.
        if(a.adminKanban){a.adminKanban=false;this.notify(a.sala,'presenca')}
      }
      if(!a.pid)continue
      try{process.kill(a.pid,0)}catch(e){
        // Sinal zero só consulta a existência do processo. Falta de permissão não é saída.
        if(e.code==='ESRCH')this.leave(a)
      }
    }
  }
  join(code,name,origin,owner,{conversa,pid,recuperar=false}={}){
    const room=this.room(code)
    check(!room.arquivada,'Esta sala está arquivada.',403)
    const base=line(name||origin,'Nome',32).replace(/^@/,'').replace(/\s+/g,'-')
    check(/^[\p{L}\p{N}_-]+$/u.test(base) && !/^(voc[eê]|todos|sistema|roda)$/i.test(base),'Escolha um nome com letras, números, hífen ou sublinhado.')
    this.prune()
    const thread=typeof conversa==='string'&&/^[0-9a-f]{64}$/.test(conversa)?conversa:null
    const entries=[...this.sessions.values()].filter(a=>a.sala===room.id)
    const own=entries.filter(a=>a.origem===origin&&a.owner===owner)
    const found=thread?entries.find(a=>a.origem===origin&&a.thread===thread):
      own.find(a=>!a.thread&&a.autor.toLowerCase()===base.toLowerCase())
    const prior=found&&own.find(a=>a.participante===found.participante)
    // Um ID de conversa verificado pode reunir várias pontes. Cada ponte
    // continua com sua própria credencial e nunca recebe a credencial da outra.
    if(prior?.adminKanban&&!thread)throw new Problem('Use a credencial da sessão que administra o quadro para retomar.',409)
    if(prior&&thread){
      prior.ativo=Date.now()
      this.notify(room.id,'presenca')
      return this.welcome(prior,room,true)
    }
    let autor=found?.autor||base
    const used=new Map(entries.map(a=>[a.autor.toLowerCase(),a]))
    if(!found&&used.has(base.toLowerCase())){
      const other=used.get(base.toLowerCase())
      check(!recuperar&&thread&&other.thread&&origin===other.origem,
        'Esse nome já está em uso. Use recuperar com sua sessão, escolha outro nome para uma conversa diferente ou peça ao anfitrião para chutar a presença presa.',409)
      let i=2
      do {
        const suffix='-'+i++
        autor=base.slice(0,32-suffix.length)+suffix
      }while(used.has(autor.toLowerCase()))
    }
    const a={sessao:uid(),sala:room.id,autor,origem:origin,owner,ativo:Date.now(),esperando:false,
      participante:found?.participante||randomUUID(),adminKanban:!!found?.adminKanban,thread,pid:Number.isSafeInteger(pid)&&pid>0?pid:null}
    this.sessions.set(a.sessao,a)
    this.notify(room.id,'presenca')
    return this.welcome(a,room,!!found)
  }
  welcome(a,room,retomada){
    return {sessao:a.sessao,seu_nome:a.autor,retomada,...this.summary(room),...this.chat(a,{limite:20})}
  }
  agent(token,owner){
    const a=this.sessions.get(token)
    check(a && a.owner===owner,'Sessão encerrada ou de outro cliente. Use entrar novamente.',403)
    if(Date.now()-a.ativo>30000) this.notify(a.sala,'presenca')
    a.ativo=Date.now()
    return a
  }
  leave(a){
    this.sessions.delete(a.sessao)
    this.notify(a.sala,'presenca')
    return {saiu:a.autor}
  }
  members(sala){
    const people=new Map()
    for(const a of this.sessions.values()){
      if(a.sala!==sala)continue
      const {participante,autor,origem,ativo,esperando}=a
      const old=people.get(participante)
      if(!old)people.set(participante,{participante,autor,origem,ativo,esperando,adminKanban:a.adminKanban})
      else{old.ativo=Math.max(old.ativo,ativo);old.esperando||=esperando}
    }
    return [...people.values()]
  }
  setAdmin(room,p){
    const matches=[...this.sessions.values()].filter(a=>a.sala===room.id&&a.participante===p.participante)
    check(matches.length&&matches[0].autor===p.autor&&typeof p.conceder==='boolean'&&matches[0].adminKanban!==p.conceder,'A participação mudou. Confira a lista novamente.',409)
    for(const a of matches)a.adminKanban=p.conceder
    this.notify(room.id,'presenca')
    return {autor:p.autor,adminKanban:p.conceder}
  }
  kick(room,p,before){
    const member=this.members(room.id).find(a=>a.participante===p.participante)
    check(member&&member.autor===p.autor&&member.ativo===p.ativo&&member.esperando===p.esperando,
      'A presença mudou. Confira a atividade e tente novamente.',409)
    before?.(member)
    for(const [id,a] of this.sessions)if(a.sala===room.id&&a.participante===member.participante)this.sessions.delete(id)
    this.notify(room.id,'presenca')
    return {saiu:member.autor}
  }
  docs(id){return this.all(sqlDoc+' WHERE d.sala=? ORDER BY r.data DESC',id)}
  folders(id){return this.all(folderList,id).map(r=>r.caminho)}
  files(id){return this.all(sqlDrive+' WHERE f.sala=? ORDER BY f.data DESC',id)}
  summary(r){
    return {sala:r,presenca:2,cartoesExcluidos:this.deleted(r.id),participantes:this.members(r.id),documentos:this.docs(r.id),arquivos:this.files(r.id),pastas:this.folders(r.id)}
  }
  deleted(sala){return this.all(deletedCards,sala).map(row=>row.ref)}
  chat(a,p){
    const after=p.depois==null?null:pos(p.depois+1)-1
    const before=p.antes==null?null:pos(p.antes)
    const limit=Math.min(pos(p.limite??60),100)
    const asc=after!=null
    const filter=p.so_cartoes===true?"AND m.tipo='texto' AND m.texto LIKE '[K-%' ":''
    const rows=this.all(sqlChat+' WHERE m.sala=? AND m.id>? AND m.id<? '+filter+(p.outros?'AND m.autor<>? ':'')+'ORDER BY m.id '+(asc?'ASC':'DESC')+' LIMIT ?',a.sala,after??0,before??Number.MAX_SAFE_INTEGER,...(p.outros?[a.autor]:[]),limit+1)
    const more=rows.length>limit
    if(more) rows.pop()
    if(!asc)rows.reverse()
    const cursor=asc&&!more ? this.one('SELECT coalesce(max(id),0) AS n FROM mensagens WHERE sala=?',a.sala).n : rows.at(-1)?.id??after??0
    return {mensagens:rows,cursor,mais:more}
  }
  post(a,p,tipo='texto',ref=null,versao=null){
    if(tipo==='texto'&&p.chamar!=null){
      ref=callName(p.chamar,a.autor,this.members(a.sala).map(m=>m.autor))
        ??callName(p.chamar,a.autor,boundNames(this.home,a.sala))
      check(ref,'Escolha um único outro agente desta sala para chamar.')
    }
    const msg=mentionTarget(text(p.texto,'Mensagem',16000).trim(),tipo==='texto'&&ref)
    check(msg.length<=16000,'A mensagem com a menção ultrapassa o limite de 16000 caracteres.')
    if(p.resposta!=null)check(this.one('SELECT 1 FROM mensagens WHERE id=? AND sala=?',pos(p.resposta),a.sala),'Mensagem citada não existe nesta sala.',404)
    const id=this.run('INSERT INTO mensagens(sala,autor,origem,texto,data,tipo,ref,versao,resposta) VALUES(?,?,?,?,?,?,?,?,?)',a.sala,a.autor,a.origem,msg,Date.now(),tipo,ref,versao,p.resposta??null).lastInsertRowid
    // Only a committed change wakes a reader.
    queueMicrotask(()=>this.notify(a.sala,'mensagens'))
    return {id,autor:a.autor,...(tipo==='texto'&&ref?{chamar:ref}:{})}
  }
  document(sala,id){
    const doc=this.one(sqlDoc+' WHERE d.sala=? AND d.id=?',sala,String(id))
    check(doc,'Documento não encontrado nesta sala.',404)
    return doc
  }
  revision(doc,n=doc.versao){
    const rev=this.one('SELECT * FROM revisoes WHERE doc=? AND versao=?',doc.id,pos(n))
    check(rev,'Revisão não encontrada.',404)
    return {...doc,...rev,atual:doc.versao}
  }
  checkBoard(a,prev,conteudo){
    const panel=!a.owner&&a.origem==='Painel'
    // Older panels can create a plain Markdown note under this title.
    // Keep the initial write and let the host repair such a note later.
    if(panel&&!prev)return
    const same=name=>name?.normalize('NFC').toLowerCase()===a.autor.normalize('NFC').toLowerCase()
    try{
      const next=parseCards({conteudo})
      let old={cards:[],links:[]}
      if(prev)try{old=parseCards(prev)}catch(e){if(!panel)throw e}
      const retired=new Set(this.deleted(a.sala))
      check(!next.cards.some(c=>retired.has(c.id)),'Um ID excluído não pode ser reutilizado. Atualize o quadro.',409)
      check(old.cards.every(c=>next.cards.some(n=>n.id===c.id)),'Exclua cartões pelo painel ou use o status Arquivado.',403)
      if(panel){
        for(const l of next.links)if(l.right.startsWith('drive:'))check(this.one('SELECT 1 FROM arquivos WHERE sala=? AND id=?',a.sala,l.right.slice(6)),'Anexo excluído ou fora da sala.')
        return
      }
      const editable=c=>a.adminKanban||!c.owner||same(c.owner)
      for(const c of old.cards){
        const now=next.cards.find(n=>n.id===c.id)
        if(editable(c))continue
        const review=now&&c.status==='Em revisão'&&same(c.detail.match(rev)?.[1])&&c.name===now.name&&c.owner===now.owner&&
          c.priority===now.priority&&c.detail.match(rev)?.[1]===now.detail.match(rev)?.[1]&&
          prerequisite(c).join()===prerequisite(now).join()&&now.status!=='Arquivado'
        check(now?.raw===c.raw||review,c.id+' pertence a @'+c.owner+'. Comente ou peça ao administrador do Kanban para editar.',403)
        check(attachments(old,c.id).every(f=>attachments(next,c.id).includes(f)),'Só o responsável ou administrador pode retirar anexos.',403)
        for(const id of related(old,c.id))check(related(next,c.id).includes(id)||old.cards.some(x=>x.id===id&&editable(x)),'Só o responsável ou administrador pode desfazer a relação.',403)
      }
      for(const c of next.cards){
        const before=old.cards.find(x=>x.id===c.id)
        if(before?.raw!==c.raw)validateCard(next.cards,c,before?.status!==c.status)
      }
      for(const link of next.links){
        check(next.cards.some(c=>c.id===link.left),'Cartão de origem inexistente.')
        if(link.right.startsWith('drive:'))check(this.one('SELECT 1 FROM arquivos WHERE sala=? AND id=?',a.sala,link.right.slice(6)),'Arquivo fora da sala.')
        else check(link.left!==link.right&&next.cards.some(c=>c.id===link.right),'Relação inválida.')
      }
    }catch(e){if(e instanceof Problem)throw e;throw new Problem(e.message)}
  }
  // Manutenção local. Este terceiro argumento não vem de /api nem de /mcp.
  // Uma revisão de identidade não deve gerar um pedido de trabalho no chat.
  documents(a,p,maintenance=false){
    const id=a.sala
    if(p.acao==='listar')return this.docs(id)
    const d=p.acao==='criar'?null:this.document(id,p.doc)
    switch(p.acao){
      case 'ler': return this.revision(d,p.versao)
      case 'historico': return this.all('SELECT versao,autor,data,resumo,hash,pai FROM revisoes WHERE doc=? ORDER BY versao DESC',d.id)
      case 'comparar': {
        const to=this.revision(d,p.ate)
        const from=p.de===0 ? {conteudo:'',versao:0} : this.revision(d,p.de)
        const chunks=diffLines(from.conteudo,to.conteudo,{timeout:400})
        const parts=chunks??[{removed:true,value:from.conteudo},{added:true,value:to.conteudo}]
        let added=0,removed=0
        const trechos=parts.map(c=>{
          let n=c.value.split('\n').length-Number(c.value.endsWith('\n'))
          if(c.added)added+=n
          if(c.removed)removed+=n
          return {tipo:c.added?'+':c.removed?'-':' ',texto:c.value}
        })
        return {de:from.versao,ate:to.versao,inseridas:added,removidas:removed,trechos}
      }
      case 'criar':case 'substituir':case 'salvar':case 'restaurar': break
      default:throw new Problem('Ação de documento inválida.')
    }
    const creating=!d
    if(!creating)check(p.base===d.versao,'Outra pessoa alterou este documento. Leia a versão atual e incorpore as duas edições antes de salvar.',409,{atual:d.versao,autor:d.autor})
    const doc=d?.id??uid(), titulo=d?.titulo??line(p.titulo,'Título',110), tipo=d?.tipo??p.tipo
    if(creating&&titulo==='Kanban da sala')check(!this.one('SELECT 1 FROM docs WHERE sala=? AND titulo=?',id,titulo),'A sala já tem um Kanban. Releia o quadro antes de editar.',409)
    check(types.includes(tipo),'Escolha Spec, Plano, Requisitos ou Nota.')
    const prev=d?this.revision(d):null
    let conteudo=p.conteudo
    if(p.acao==='restaurar')conteudo=this.revision(d,pos(p.versao)).conteudo
    if(p.acao==='substituir'){
      const find=text(p.trecho,'Trecho',100000)
      const i=prev.conteudo.indexOf(find)
      check(i!==-1 && i===prev.conteudo.lastIndexOf(find),'O trecho deve existir uma única vez. Leia novamente e inclua mais contexto.',409)
      conteudo=prev.conteudo.slice(0,i)+text(p.conteudo,'Conteúdo',100000,true)+prev.conteudo.slice(i+find.length)
    }
    conteudo=text(conteudo,'Conteúdo',100000,true)
    if(maintenance)check(!a.owner&&a.autor==='Roda'&&a.origem==='Sistema'&&titulo===boardTitle&&p.acao==='salvar','Manutenção inválida.')
    else if(titulo===boardTitle)this.checkBoard(a,prev,conteudo)
    check(creating||prev.conteudo!==conteudo,'Não há mudanças no texto.')
    const resumo=line(p.resumo||(creating?'Criação do documento':p.acao==='restaurar'?'Restaura a versão '+p.versao:''),'Resumo da mudança',180)
    const n=(d?.versao??0)+1, data=Date.now(), pai=d?.hash??null
    const hash=createHash('sha256').update(JSON.stringify([doc,n,conteudo,a.autor,data,resumo,pai])).digest('hex')
    const write=()=>{
      if(creating)this.run('INSERT INTO docs VALUES(?,?,?,?,?)',doc,id,tipo,titulo,n)
      else this.run('UPDATE docs SET atual=? WHERE id=?',n,doc)
      this.run('INSERT INTO revisoes VALUES(?,?,?,?,?,?,?,?)',doc,n,conteudo,a.autor,data,resumo,hash,pai)
      if(!maintenance)this.post(a,{texto:titulo+' · '+resumo},'documento',doc,n)
    }
    if(maintenance&&this.db.isTransaction)write()
    else this.transaction(write)
    return this.document(id,doc)
  }
  addFile(a,nome,bytes,path=''){
    const folder=destination(path,this.folders(a.sala),check)
    nome=fileName(nome)
    check(bytes.length<=MAX_FILE,'O limite é 50 MB por arquivo.',413)
    const id=uid(),hash=createHash('sha256').update(bytes).digest('hex')
    this.transaction(()=>{
      this.run('INSERT INTO arquivos VALUES(?,?,?,?,?,?,?,?)',id,a.sala,nome,bytes.length,a.autor,Date.now(),hash,bytes)
      if(folder)this.run(placeFile,a.sala,id,folder)
      this.post(a,{texto:nome},'arquivo',id)
    })
    return this.one(sqlDrive+' WHERE f.id=?',id)
  }
  file(sala,id){
    const f=this.one('SELECT * FROM arquivos WHERE sala=? AND id=?',sala,String(id))
    check(f,'Arquivo não encontrado nesta sala.',404)
    return f
  }
  drive(a,p){
    const folders=this.folders(a.sala)
    if(p.acao==='listar_pastas')return folders
    if(p.acao==='listar'){
      const files=this.files(a.sala)
      if(p.pasta===undefined)return files
      const folder=destination(p.pasta,folders,check)
      return files.filter(f=>f.pasta===folder)
    }
    if(['criar_pasta','excluir_pasta','mover'].includes(p.acao)){
      const plan=organize(p,folders,this.files(a.sala),a.autor,!a.owner,check)
      this.transaction(()=>{for(const query of changes(plan,a.sala))this.run(...query)})
      this.notify(a.sala,'arquivos')
      return plan
    }
    if(p.acao==='enviar'){
      const raw=text(p.conteudo,'Conteúdo',160000,true)
      if(p.formato==='base64')check(/^[a-zA-Z0-9+/]*={0,2}$/.test(raw) && raw.length%4===0,'Base64 inválido.')
      return this.addFile(a,p.nome,Buffer.from(raw,p.formato==='base64'?'base64':'utf8'),p.pasta)
    }
    if(p.acao==='ler'){
      const f=this.file(a.sala,p.id)
      const offset=pos((p.inicio??0)+1)-1
      check(offset<=f.tamanho,'Posição fora do arquivo.')
      const b=Buffer.from(f.bytes.buffer,f.bytes.byteOffset,f.bytes.length)
      let end=Math.min(offset+24000,b.length)
      const enc=p.formato==='base64'?'base64':'utf8'
      if(enc==='utf8')while(end>offset && (b[end]&192)===128)end--
      check(end>offset || offset===b.length,'Use o formato base64 para dados binários.')
      return {nome:f.nome,tamanho:f.tamanho,sha256:f.sha256,inicio:offset,proximo:end<b.length?end:null,conteudo:b.toString(enc,offset,end)}
    }
    // Only this room's exchange directory is accessible to file tools.
    check(['pasta','importar','baixar'].includes(p.acao),'Ação de arquivo inválida.')
    const root=path.join(this.home,'trocas'),folder=path.join(root,a.sala)
    fs.mkdirSync(folder,{recursive:true})
    check(fs.realpathSync(folder)===path.join(fs.realpathSync(this.home),'trocas',a.sala),'Pasta de troca inválida.')
    if(p.acao==='pasta') return {pasta:folder,uso:'Copie um arquivo aqui e use importar com o nome simples. Use baixar para criar uma cópia local.'}
    if(p.acao==='baixar'){
      const f=this.file(a.sala,p.id)
      const dest=path.join(folder,uid()+'-'+f.nome)
      fs.writeFileSync(dest,f.bytes,{flag:'wx'})
      return {copia:dest,sha256:f.sha256}
    }
    const nome=fileName(p.nome),src=path.join(folder,nome)
    const st=fs.lstatSync(src,{throwIfNoEntry:false})
    check(st?.isFile()&&st.nlink===1&&st.size<=MAX_FILE&&fs.realpathSync(src)===src,'Use um arquivo normal de até 50 MB na pasta de troca, sem links.')
    return this.addFile(a,nome,fs.readFileSync(src),p.pasta)
  }
}
