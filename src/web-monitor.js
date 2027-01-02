// A heartbeat reports the browser's ability to receive a call. It never
// counts as MCP activity, a room event or an acknowledgement of a message.
export const heartbeatTTL=150000
const states=new Set(['ready','busy','draft','approval','missing','recovering','paused','offline','off','problem'])
export function signal(state){
  if(states.has(state))return state
  if(['panel','encerrado','changed'].includes(state))return 'offline'
  if(['buttonMissing','insertFailed','uncertain','expired'].includes(state))return 'problem'
  if(['clicked','intervalo','limite','agrupando'].includes(state))return 'ready'
  return 'off'
}
export function pulse(value,at=Date.now()){
  return states.has(value)?{state:value,at}:null
}
export function fresh(m,now=Date.now()){
  return !!m&&Number.isFinite(m.at)&&m.at<=now+30000&&m.at>now-heartbeatTTL
}
export const watching=m=>fresh(m)&&['ready','busy','draft','approval','missing','problem'].includes(m.state)
