import {randomBytes} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {WebSocket} from 'ws'
import {config} from './online.mjs'
import {check,Problem} from './store.mjs'
import {webApp} from '../server/base.js'
import {boardCall} from './kanban.mjs'
import {title,parse} from './cards.js'
import {changes,mentions} from './wake-engine.mjs'
import {rate} from './web-rate.js'
import {pulse} from './web-monitor.js'

const token=()=>randomBytes(24).toString('hex')
const allowed=['entrar','recuperar','sala','enviar','acompanhar','documentos','kanban','drive','buscar_contexto','sair']
const drive=['listar','listar_pastas','criar_pasta','mover','ler','enviar']
const key=(sala,app)=>sala+':'+app
const cursor=(store,sala)=>store.one('SELECT coalesce(max(id),0) n FROM mensagens WHERE sala=?',sala).n

// Only granted rooms have an outbound connection. Neither the local MCP
// credential nor the per-client session ever leaves this process.
export function localWeb({home,store,handle,available}){
  const grants=new Map()
  function remove(g){
    if(grants.get(g.key)!==g)return
    grants.delete(g.key)
    clearTimeout(g.retry)
    const a=store.sessions.get(g.session)
    if(a)store.leave(a)
    g.abort.emit('close')
    g.ws?.close()
  }
  function changed(id,what){
    for(const g of grants.values()){
      if(g.sala!==id)continue
      if(what==='sala_excluida'||what==='salas'&&store.room(id).arquivada||
        what==='presenca'&&g.session&&!store.sessions.has(g.session))remove(g)
    }
  }
  function checkGrant(g){
    check(grants.get(g.key)===g&&g.ready&&!store.room(g.sala).arquivada,'Permissão encerrada.',403)
  }
  async function invoke(g,p){
    checkGrant(g)
    const {sala,agent}=g
    check(allowed.includes(p.op)&&(!p.sala||p.sala===sala)&&
      (p.op!=='drive'||drive.includes(p.acao)),'A ponte só aceita ferramentas da sala.',403)
    if(['entrar','recuperar'].includes(p.op)){
      available(sala)
      check(p.sala===sala&&(!p.sessao||p.sessao===g.external),'Sessão de outra sala.',403)
      let result
      if(g.session){
        const a=store.agent(g.session,agent.id)
        result=store.welcome(a,store.room(sala),true)
      }else{
        result=store.join(sala,agent.name,agent.name,agent.id,{recuperar:true})
        g.session=result.sessao
        g.external=sala+'.'+token()
        g.link=token()
      }
      if(p.convite)g.convite=p.convite
      g.read=result.cursor
      return {...result,sessao:g.external,kanban:'Quadro local. Use listar e a versão do quadro como base.'}
    }
    check(g.session&&p.sessao===g.external,'Use entrar com o ID local.',403)
    const request=async data=>{
      checkGrant(g)
      check(data.op!=='entrar'&&data.op!=='desligar','Operação indisponível.',403)
      return handle({...data,sessao:g.session},agent,g.abort)
    }
    if(p.op==='kanban'){
      return boardCall({p,actor:agent.name,home,request:async data=>({content:[{text:JSON.stringify(await request(data))}]})})
    }
    if(p.op==='sair'){
      const a=store.agent(g.session,agent.id)
      g.external=g.session=g.link=g.convite=null
      return store.leave(a)
    }
    const out=await request(p)
    if(p.op==='acompanhar'){
      g.read=Math.max(g.read,out.cursor)
      if(p.segundos>0)g.pollUntil=Date.now()+65000
    }
    return out
  }
  function connect(g,cfg){
    const address=cfg.url.replace(/^http/,'ws')+'/sala-local?'+new URLSearchParams({sala:g.sala,app:g.app})
    const ws=g.ws=new WebSocket(address,{headers:{Authorization:'Bearer '+cfg.admin},followRedirects:false,handshakeTimeout:8000,maxPayload:2100000})
    g.pong=true
    ws.on('pong',()=>{g.pong=true})
    ws.on('error',()=>{})
    ws.on('unexpected-response',(_,res)=>{
      res.resume()
      if([401,403,409].includes(res.statusCode))remove(g)
      ws.terminate()
    })
    ws.on('close',()=>{
      g.ready=false
      g.abort.emit('close')
      if(grants.get(g.key)!==g)return
      if(!g.proof)return remove(g)
      g.retry=setTimeout(()=>connect(g,cfg),Math.min(30000,1500*2**g.attempt++))
    })
    ws.on('message',async raw=>{
      if(g.ws!==ws||grants.get(g.key)!==g)return
      let item
      try{item=JSON.parse(raw)}catch{return remove(g)}
      if(!g.ready){
        if(!/^[0-9a-f]{64}$/.test(item?.proof)||g.proof&&g.proof!==item.proof)return remove(g)
        g.proof=item.proof
        g.ready=true
        g.attempt=0
        return
      }
      if(!item||item.sala!==g.sala||item.app!==g.app||!Number.isSafeInteger(item.ate)||item.ate<Date.now()||
        !/^[a-f0-9]{32}$/.test(item.id))return
      const {id}=item
      let data
      try{
        const out=await invoke(g,item.p)
        data=JSON.stringify({id,out})
        check(data.length<=2400000,'Resposta muito grande. Consulte menos itens.')
      }catch(e){
        data=JSON.stringify({id,erro:e instanceof Problem||item.p?.op==='kanban'?e.message:'Falha na ferramenta da sala.'})
      }
      if(grants.get(g.key)===g&&g.ws===ws&&ws.readyState===1)ws.send(data)
    })
  }
  // Only panel actions can start a local wake. Agent replies never generate
  // new web calls. Re-evaluate the current assignment before reserving it.
  function wake(g,p){
    const a=store.sessions.get(g.session)
    if(!a||g.link!==p.vinculo)return {estado:'encerrado'}
    if(!g.ready)return {estado:'recovering'}
    const seen=pulse(p.monitor)
    if(seen&&!p.reservar)a.monitor=seen
    const now=Date.now(),end=cursor(store,g.sala),empty={estado:'vazio',cursor:end}
    const after=Math.max(g.read,g.reserved,p.depois)
    if(after>=end)return empty
    const events=store.all("SELECT * FROM mensagens WHERE sala=? AND id>? AND data>=? AND origem='Painel' AND autor='Você' AND tipo IN ('texto','documento') ORDER BY id",
      g.sala,after,now-300000)
    const target=a.autor.toLowerCase()
    const first=events.find(m=>{
      if(m.tipo==='texto'){
        const names=mentions(m.texto)
        return names.has(target)||names.has('todos')
      }
      const doc=store.docs(g.sala).find(d=>d.id===m.ref&&d.titulo===title)
      if(!doc)return false
      const before=m.versao>1?parse(store.revision(doc,m.versao-1)).cards:[]
      const current=parse(store.revision(doc,m.versao)).cards
      const intent=changes(before,current).get(target)
      if(!intent)return false
      const cards=parse(store.revision(doc)).cards
      return cards.some(c=>intent.endsWith(' '+c.id)&&changes(cards.filter(other=>other.id!==c.id),cards).has(target))
    })
    if(!first)return empty
    if(a.esperando||g.pollUntil>now||now-first.data<4000)return {estado:'agrupando',espera:4500}
    const limit=rate(g.times,now)
    if(limit.estado)return limit
    if(p.reservar!==first.id)return {estado:'pronto',evento:first.id,cursor:end}
    g.times=[...limit.recent,now]
    g.reserved=end
    return {estado:'reservado',evento:first.id,cursor:end}
  }
  async function control(p){
    const {op,sala,app}=p
    if(op==='salas_web'){
      return {login:'PC',salas:[...grants.values()].filter(g=>g.ready&&g.app===app&&g.link).map(g=>({
        sala:g.sala,nome:store.room(g.sala).nome,autor:g.agent.name,cursor:cursor(store,g.sala),vinculo:g.link,
        participante:store.sessions.get(g.session)?.participante
      }))}
    }
    const room=store.room(sala)
    check(room.id===sala&&!room.arquivada,'Sala indisponível.',403)
    const list=()=>[...grants.values()].filter(g=>g.sala===sala).map(g=>({app:g.app,conectado:g.ready,participando:!!g.session}))
    if(op==='listar')return list()
    const provider=typeof app==='string'&&webApp(app)
    check(provider,'Agente inválido.')
    const k=key(sala,app),g=grants.get(k)
    if(op==='revogar'){if(g)remove(g);return list()}
    if(op==='permitir'){
      const cfg=config(home)
      check(cfg?.admin,'Vincule o PC ao Roda Cloud.')
      available(sala)
      check(!g,'O agente já tem permissão nesta sala.',409)
      const entry={sala,app,key:k,agent:{name:provider.name,id:token()},abort:new EventEmitter(),times:[],ready:false,attempt:0,reserved:cursor(store,sala)}
      grants.set(k,entry)
      try{
        connect(entry,cfg)
        for(let i=0;i<90&&!entry.ready&&grants.has(k);i++)await new Promise(resolve=>setTimeout(resolve,100))
        check(entry.ready&&grants.get(k)===entry,'A ponte não conectou. Confira a internet e a autorização Entrar por ID do '+provider.title+' na conta anfitriã.',409)
        return list()
      }catch(e){remove(entry);throw e}
    }
    if(op==='despertar_web')return g?wake(g,p):{estado:'encerrado'}
    check(op==='convite_web'&&g?.ready,'Autorize este agente na sala local.',403)
    return {disponivel:true,agente:g.session&&p.convite&&p.convite===g.convite?
      {sala,nome:room.nome,autor:provider.name,cursor:cursor(store,sala),vinculo:g.link,participante:store.sessions.get(g.session)?.participante}:null}
  }
  function monitors(sala){
    const rows=[]
    for(const g of grants.values()){
      if(g.sala!==sala)continue
      const a=store.sessions.get(g.session)
      if(a)rows.push({participante:a.participante,...(g.ready?a.monitor:pulse('recovering'))})
    }
    return rows
  }
  const cycle=setInterval(()=>{
    for(const g of grants.values())if(g.ws?.readyState===WebSocket.OPEN){
      if(!g.pong)g.ws.terminate()
      else{g.pong=false;g.ws.ping()}
    }
  },30000).unref()
  return {changed,control,monitors,enabled:()=>grants.size>0,close:()=>{clearInterval(cycle);for(const g of grants.values())remove(g)}}
}
