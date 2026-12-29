import {randomBytes} from 'node:crypto'
import {WebSocket} from 'ws'
import {config,remote,relay} from './online.mjs'
import {check,Problem} from './store.mjs'
import {fileCommand,project,validateRoot} from './pc-files.mjs'
import {sandbox} from './pc-sandbox.mjs'
import {groups,commands,help} from './pc-commands.js'

const uid=()=>randomBytes(16).toString('hex')
const safe=e=>e instanceof Problem?e.message:'A operação falhou no PC. Verifique a pasta e as permissões locais.'
const address=(cfg,sala)=>cfg.url+'/pc?sala='+encodeURIComponent(sala)
const headers=cfg=>({Authorization:'Bearer '+cfg.admin})
const allowed=groups.map(([id])=>id)
const ttl=10*60000
// Deliberately process-local. A PC restart cannot re-create a grant.
export function pcBridge({home,store}){
  const rooms=new Map(),jobs=new Map(),history=[]
  let busy=0
  function log(g,op,result){
    history.unshift({sala:g.sala,autor:g.autor,op,resultado:result,hora:Date.now()})
    history.splice(150)
  }
  async function agents(sala){
    if(!remote(sala)){
      const r=store.room(sala)
      check(r.id===sala&&!r.arquivada,'Selecione uma sala ativa.')
      store.prune()
      return store.members(sala).map(a=>({id:a.participante,autor:a.autor,origem:a.origem}))
    }
    const cfg=config(home)
    check(cfg,'Vincule o computador à nuvem.')
    const res=await fetch(address(cfg,sala),{headers:headers(cfg),signal:AbortSignal.timeout(8000),redirect:'error'})
    check(res.ok,'A nuvem não confirmou o acesso do computador a esta sala.',403)
    return (await res.json()).agentes
  }
  function valid(g){
    return g&&rooms.get(g.sala)?.grants.get(g.id)===g&&g.until>Date.now()
  }
  function cancel(g){
    for(const [id,j] of jobs)if(j.g===g){j.controller.abort();jobs.delete(id)}
  }
  function remove(room,g,reason){
    cancel(g)
    room.grants.delete(g.id)
    log(g,'acesso',reason)
    if(!room.grants.size){
      rooms.delete(room.sala)
      clearTimeout(room.retry)
      room.ws?.terminate()
    }
  }
  function disable(sala){
    const room=rooms.get(sala)
    if(room)for(const g of room.grants.values())remove(room,g,'revogado')
  }
  function prune(){
    for(const room of rooms.values()){
      for(const g of room.grants.values()){
        if(!valid(g))remove(room,g,'expirado')
        else if(!remote(g.sala)&&!store.members(g.sala).some(a=>a.participante===g.id))remove(room,g,'sessão encerrada')
      }
    }
    for(const [id,j] of jobs)if(j.finished&&j.finished+ttl<Date.now())jobs.delete(id)
  }
  async function active(g){
    if(!valid(g))return false
    const list=await agents(g.sala)
    return valid(g)&&list.some(a=>a.id===g.id)
  }
  async function publish(g,png,perfil){
    check(await active(g),'Sessão ou autorização encerrada.',403)
    const nome='captura-'+(perfil==='celular'?'celular':'desktop')+'-'+uid().slice(0,8)+'.png'
    if(!remote(g.sala))return store.addFile({sala:g.sala,autor:g.autor,origem:'Ponte do PC'},nome,png)
    const cfg=config(home)
    check(cfg.url===g.url,'O vínculo do PC mudou.')
    const res=await relay(cfg,'/upload?'+new URLSearchParams({sala:g.sala,nome}),png)
    check(res.ok,'Não foi possível salvar a captura no Drive.')
    return res.json()
  }
  function start(g,p){
    check(busy<2&&jobs.size<40&&![...jobs.values()].some(j=>j.g===g&&!j.finished),'Aguarde a tarefa anterior ou consulte resultado.',429)
    const tarefa=uid(),j={g,controller:new AbortController(),state:'executando',op:p.comando}
    const running=sandbox(g,p,j.controller.signal)
    jobs.set(tarefa,j)
    busy++
    running.then(async result=>{
      if(j.controller.signal.aborted||!valid(g))return
      if(result.png)result={arquivo:await publish(g,result.png,p.perfil)}
      if(!j.controller.signal.aborted&&valid(g)){
        j.out=result
        j.state=result.codigo?'falhou':'concluída'
      }
    }).catch(e=>{
      if(!j.controller.signal.aborted){j.state='falhou';j.out={erro:safe(e)}}
    }).finally(()=>{
      busy--
      j.finished=Date.now()
      log(g,p.comando,j.state)
    })
    return {tarefa,estado:j.state,proximo:'Use resultado com a tarefa. A saída fica disponível por 10 minutos.'}
  }
  function dispatch(sala,id,op,p){
    const g=rooms.get(sala)?.grants.get(id)
    if(op==='help_command'){
      if(!valid(g))return {comandos:{},aviso:'Sem acesso ao PC. Peça ao anfitrião para liberar sua participação nesta sala.'}
      return {...help(g.rights,p.comando),expira:g.until}
    }
    check(op==='exec_command'&&valid(g),'Este agente não tem autorização do PC nesta sala.',403)
    const cmd=p.comando
    try{
      check(typeof cmd==='string'&&Object.hasOwn(commands,cmd),'Operação inválida. Consulte help_command.')
      const group=commands[cmd][0]
      if(group==='job'){
        const job=jobs.get(p.tarefa)
        check(job?.g===g,'Tarefa inexistente ou expirada.',404)
        if(cmd==='cancelar'&&!job.finished){job.state='cancelada';job.controller.abort()}
        return {tarefa:p.tarefa,estado:job.state,...job.out}
      }
      check(g.rights.includes(group),'Operação não liberada para este agente nesta sala.',403)
      validateRoot(g,home)
      const asyncTask=['teste','build','print'].includes(group)
      const out=asyncTask?start(g,p):fileCommand(g,p)
      log(g,cmd,asyncTask?'iniciada':'ok')
      return out
    }catch(e){
      log(g,Object.hasOwn(commands,cmd)?cmd:'inválida','recusada')
      throw new Problem(safe(e),e instanceof Problem?e.status:400)
    }
  }
  function connect(room){
    if(!remote(room.sala)||rooms.get(room.sala)!==room||!room.grants.size)return
    const cfg=config(home)
    if(!cfg||cfg.url!==room.url)return disable(room.sala)
    const ws=room.ws=new WebSocket(address(cfg,room.sala).replace(/^http/,'ws'),{headers:headers(cfg),handshakeTimeout:8000,maxPayload:512*1024,followRedirects:false})
    ws.on('error',()=>{})
    ws.on('open',()=>{room.delay=1500;room.pong=true})
    ws.on('pong',()=>{room.pong=true})
    ws.on('message',bytes=>{
      if(ws!==room.ws||rooms.get(room.sala)!==room)return
      let pkt
      try{pkt=JSON.parse(bytes.toString())}catch{return}
      if(!pkt||pkt.sala!==room.sala||!/^[a-f0-9]{32}$/.test(pkt.id)||!Number.isSafeInteger(pkt.ate)||pkt.ate<Date.now()||room.recent.has(pkt.id))return
      room.recent.add(pkt.id)
      if(room.recent.size>256)room.recent.delete(room.recent.values().next().value)
      let reply
      try{reply={id:pkt.id,out:dispatch(room.sala,pkt.agente,pkt.op,pkt.args)}}
      catch(e){reply={id:pkt.id,erro:safe(e)}}
      if(ws.readyState===1)ws.send(JSON.stringify(reply))
    })
    ws.on('close',()=>{
      if(rooms.get(room.sala)!==room||room.ws!==ws)return
      room.retry=setTimeout(()=>{
        try{connect(room)}catch{disable(room.sala)}
      },room.delay)
      room.delay=Math.min(60000,room.delay*2)
    })
  }
  function describe(sala,list,warning){
    const room=rooms.get(sala)
    return {sala,agentes:list,aviso:warning,pasta:room?.root||'',conectado:!!room&&(!remote(sala)||room.ws?.readyState===1),
      ativos:[...rooms.values()].map(r=>({sala:r.sala,total:r.grants.size})),
      acessos:[...room?.grants.values()||[]].map(g=>({id:g.id,autor:g.autor,origem:g.origem,ate:g.until,direitos:g.rights,versao:g.version})),
      historico:history.filter(v=>v.sala===sala).slice(0,10)}
  }
  async function control(p){
    prune()
    const {sala,op}=p
    check(typeof sala==='string'&&/^(?:CF-)?[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(sala),'Sala inválida.')
    if(op==='desligar'){
      for(const id of [...rooms.keys()])disable(id)
      return describe(sala,[])
    }
    if(op==='remover'){
      const room=rooms.get(sala)
      if(!p.id)disable(sala)
      else{
        const g=room?.grants.get(p.id)
        check(g&&g.version===p.versao,'A permissão mudou. Reabra a ponte.',409)
        remove(room,g,'revogado')
      }
      return describe(sala,[])
    }
    let list
    try{list=await agents(sala)}catch(e){
      if(op==='estado')return describe(sala,[],safe(e))
      throw new Problem(safe(e))
    }
    const previous=rooms.get(sala)
    if(previous)for(const g of previous.grants.values()){
      if(!list.some(a=>a.id===g.id))remove(previous,g,'sessão encerrada')
    }
    if(op==='estado')return describe(sala,list)
    check(op==='salvar','Operação desconhecida.')
    const a=list.find(row=>row.id===p.id)
    check(a,'O agente saiu ou mudou de sessão. Reabra a ponte.',409)
    const rights=allowed.filter(key=>Array.isArray(p.direitos)&&p.direitos.includes(key))
    check(rights.length&&[1,8,24].includes(p.horas),'Selecione as permissões e a duração.')
    check(!rights.includes('editar')||rights.includes('ler'),'Editar requer leitura.')
    check(!rights.includes('commit')||rights.includes('git')&&rights.includes('ler')&&(rights.includes('editar')||rights.includes('criar')),'Commit requer leitura, Git e permissão para criar ou editar.')
    check(!rights.some(k=>['teste','build','print','git'].includes(k))||rights.includes('ler'),'Esta operação também requer leitura do projeto.')
    const path=project(p.pasta,home)
    const url=remote(sala)?config(home)?.url:null
    const room=rooms.get(sala)||{sala,url,...path,grants:new Map(),delay:1500,recent:new Set()}
    check(room.root===path.root&&room.stamp===path.stamp&&room.url===url,'Revogue os acessos existentes da sala para mudar de pasta ou de nuvem.',409)
    const old=room.grants.get(a.id)
    check((old?.version||'')===(p.versao||''),'Permissão alterada. Reabra a ponte.',409)
    if(old)cancel(old)
    const g={...a,...path,sala,url,rights,until:Date.now()+p.horas*3600000,version:uid(),edits:new Map()}
    room.grants.set(a.id,g)
    if(!rooms.has(sala)){
      rooms.set(sala,room)
      try{connect(room)}catch{disable(sala);throw new Problem('A nuvem não está disponível.')}
    }
    log(g,'acesso',old?'atualizado':'liberado')
    return describe(sala,list)
  }
  const cycle=setInterval(()=>{
    prune()
    for(const room of rooms.values())if(room.ws?.readyState===1){
      if(!room.pong)room.ws.terminate()
      else{room.pong=false;room.ws.ping()}
    }
  },30000).unref()
  return {control,dispatch,disable,prune,enabled:()=>rooms.size>0,close(){clearInterval(cycle);for(const sala of [...rooms.keys()])disable(sala)}}
}
