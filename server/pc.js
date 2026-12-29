import {check,digest,Problem,uid,validRoom} from './base.js'
import {allowKey} from './accounts.js'

const tag='ponte-v1'
const proof=(a)=>digest('pc-v1:'+a.participante+':'+a.sessao)
const hostRoom=(db,id)=>db.one("SELECT id FROM salas WHERE id=? AND arquivada=0 AND (dono='principal' OR equipe=1)",id)

// This endpoint is for the trusted PC, never the browser, an OAuth client or
// the mobile panel. Only the PC stores the folder and permission selections.
export async function pcRoute(req,db,owner){
  check(owner&&!req.headers.has('origin')&&req.method==='GET','Somente o computador vinculado.',403)
  const sala=new URL(req.url).searchParams.get('sala')
  check(validRoom(sala)&&await hostRoom(db,sala),'Sala ausente, arquivada ou fora da administração deste PC.',403)
  if(req.headers.get('upgrade')?.toLowerCase()==='websocket')
    return db.env.ROOM.getByName(sala).fetch(req)
  const agents=await db.all(`SELECT a.participante,a.autor,a.sessao,k.nome origem,p.login FROM agentes a
    JOIN acessos k ON k.id=a.acesso JOIN pessoas p ON p.id=k.conta
    WHERE a.sala=? AND a.sessao IS NOT NULL AND a.expulso=0 AND a.ativo>? ORDER BY a.rowid`,sala,Date.now()-8*3600000)
  return Response.json({agentes:agents.map(a=>({id:proof(a),autor:a.autor,origem:a.origem,login:a.login}))})
}
async function authenticate(db,id,key,sessao){
  const a=key&&await db.one(`SELECT a.participante,a.sessao,a.ativo,k.conta FROM agentes a JOIN acessos k ON k.id=a.acesso
    WHERE a.sala=? AND k.chave=? AND (k.sala IS NULL OR k.sala=?) AND a.sessao=? AND a.expulso=0 AND a.ativo>?`,
    id,key,id,sessao,Date.now()-8*3600000)
  check(a&&await hostRoom(db,id)&&await allowKey(db,a,id),'Sessão da ponte encerrada ou sala sem acesso.',403)
  const now=Date.now()
  if(now-a.ativo>15000)await db.run("UPDATE agentes SET ativo=? WHERE sala=? AND participante=? AND sessao=? AND ativo<?",now,id,a.participante,sessao,now-15000)
  return proof(a)
}
export function computer(ctx,db){
  // An in-flight request is bound to exactly one connection. No replay, no
  // deferred execution upon reconnect, no command or result stored in D1.
  const pending=new Map()
  const sockets=()=>ctx.getWebSockets(tag).filter(s=>s.readyState===1)
  return {
    attach(server){
      check(!sockets().length,'Já existe um PC conectado a esta sala.',409)
      ctx.acceptWebSocket(server,[tag])
    },
    close(ws){
      for(const entry of pending.values())if(entry.ws===ws)entry.finish({erro:'PC desconectado. Confira o projeto antes de repetir.'})
    },
    message(ws,data){
      if(!ctx.getTags(ws).includes(tag)||typeof data!=='string'||data.length>256000)return ws.close(1008,'Canal inválido')
      let packet
      try{packet=JSON.parse(data)}catch{return ws.close(1008,'Formato inválido')}
      const item=pending.get(packet?.id)
      if(item?.ws===ws)item.finish(packet)
    },
    async call(sala,key,p){
      const agente=await authenticate(db,sala,key,p.sessao)
      const ws=sockets()[0]
      if(!ws&&p.op==='help_command')return {comandos:{},aviso:'PC desconectado ou sem permissões nesta sala. Configure Ponte do PC no painel local.'}
      check(ws,'Ponte do PC indisponível nesta sala.',503)
      check(pending.size<12,'Ponte ocupada. Aguarde as solicitações anteriores.',429)
      const {sessao,op,...args}=p
      const id=uid(16),msg=JSON.stringify({id,sala,agente,op,args,ate:Date.now()+12000})
      check(msg.length<=160000,'Pedido muito grande para a ponte.')
      const reply=await new Promise(resolve=>{
        const finish=value=>{clearTimeout(timer);pending.delete(id);resolve(value)}
        const timer=setTimeout(()=>finish({erro:'O PC não confirmou a operação. Verifique o resultado antes de repetir.'}),15000)
        pending.set(id,{ws,finish})
        try{ws.send(msg)}catch{finish({erro:'O computador se desconectou.'})}
      })
      check(agente===await authenticate(db,sala,key,sessao),'A sessão mudou.',403)
      if(reply.erro)throw new Problem(String(reply.erro).slice(0,320),403)
      check(reply.out&&typeof reply.out==='object','Resposta inválida do PC.')
      return reply.out
    }
  }
}
