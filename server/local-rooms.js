import {check,digest,uid,webApp,Problem,failure} from './base.js'

export const localId=id=>typeof id==='string'&&/^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(id)
const channel=(env,id,app)=>env.ROOM.getByName('local:'+id+':'+app)
const tag='sala-local-v1'
async function grant(d,app){
  const provider=typeof app==='string'&&webApp(app)
  check(provider,'Agente web inválido.',403)
  const row=await d.one("SELECT chave FROM acessos WHERE id=? AND conta='principal' AND sala IS NULL",provider.id)
  check(row,'Conecte o aplicativo ao Roda Cloud com a opção Entrar por ID.',403)
  return digest('local-v1:'+row.chave)
}
// Each socket has one principal, one OAuth grant, one room, one provider.
// No persisted messages, offline jobs, retries of writes or room listings.
export async function localRoute(req,d,owner){
  check(owner&&!req.headers.has('origin')&&req.method==='GET'&&req.headers.get('upgrade')?.toLowerCase()==='websocket','Use o computador vinculado.',403)
  const q=new URL(req.url).searchParams,id=q.get('sala'),app=q.get('app')
  check(localId(id),'ID local inválido.')
  const proof=await grant(d,app)
  const headers=new Headers(req.headers)
  headers.delete('authorization')
  headers.set('x-roda-grant',proof)
  return channel(d.env,id,app).fetch(new Request(req.url,{headers}))
}
export async function requestLocal(d,id,web,p){
  try{
    check(web?.modo==='id'&&(web.conta??'principal')==='principal'&&web.sala===null&&
      typeof web.app==='string'&&webApp(web.app)&&localId(id),'Esta conexão não permite entrada em salas locais.',403)
    check(!['exec_command','help_command'].includes(p.op),'Esta ponte permite apenas as ferramentas da sala.',403)
    return await channel(d.env,id,web.app).callLocal(id,web.app,digest('local-v1:'+web.key),p)
  }catch(e){return failure(e)}
}
export function localChannel(ctx,d){
  const pending=new Map()
  return {
    attach(ws,proof){
      check(proof&&ctx.getWebSockets(tag).every(s=>s.readyState!==1),'Já existe uma ponte para este agente.',409)
      ctx.acceptWebSocket(ws,[tag,proof])
      ws.send(JSON.stringify({proof}))
    },
    owns:ws=>ctx.getTags(ws).includes(tag),
    close(ws){
      for(const item of pending.values())if(item.ws===ws)item.finish({erro:'O PC desconectou. Confira a sala antes de repetir.'})
    },
    message(ws,raw){
      if(typeof raw!=='string'||raw.length>2400000)return ws.close(1008,'Resposta inválida')
      let reply
      try{reply=JSON.parse(raw)}catch{return ws.close(1008,'Resposta inválida')}
      const item=pending.get(reply?.id)
      if(item?.ws===ws)item.finish(reply)
    },
    async call(sala,app,proof,p){
      try{
        const ws=ctx.getWebSockets(proof).find(s=>s.readyState===1)
        check(ws,'Sala local indisponível. Confira o PC e a permissão deste agente.',403)
        check(pending.size<8,'A ponte está ocupada.',429)
        const id=uid(16),body=JSON.stringify({id,sala,app,p,ate:Date.now()+12000})
        check(body.length<=512000,'Pedido muito grande.')
        const reply=await new Promise(resolve=>{
          const finish=data=>{clearTimeout(timer);pending.delete(id);resolve(data)}
          const timer=setTimeout(()=>finish({erro:'O PC não confirmou a operação. Confira a sala antes de repetir.'}),p.op==='acompanhar'?51000:15000)
          pending.set(id,{ws,finish})
          try{ws.send(body)}catch{finish({erro:'O computador se desconectou.'})}
        })
        if(reply.erro)throw new Problem(String(reply.erro).slice(0,320),403)
        check(proof===await grant(d,app),'A permissão mudou.',403)
        return {body:reply.out}
      }catch(e){return failure(e)}
    }
  }
}
