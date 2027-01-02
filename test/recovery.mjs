import assert from 'node:assert/strict'
import {checkpoint,pendingRecovery,probe,recover,restorePanel} from '../extension/recovery.js'
import {localPanel} from '../extension/common.js'
import {Store} from '../src/store.mjs'
import {fresh,heartbeatTTL,pulse,watching} from '../src/web-monitor.js'

const time=Date.now()
assert(!fresh(pulse('ready',time-heartbeatTTL),time))
assert(!watching(pulse('recovering')))
assert(!pulse('inventado'))
const old=time-9*3600000
const active={ativo:old,monitor:pulse('ready'),adminKanban:true}
const sessions=new Map([['a',active],['b',{ativo:old,monitor:pulse('ready',time-heartbeatTTL)}],['c',{ativo:old}]])
Store.prototype.prune.call({sessions,notify(){},leave(a){for(const [k,v] of sessions)if(a===v)sessions.delete(k)}})
assert.deepEqual([...sessions.keys()],['a'])
assert.equal(active.ativo,old)
assert.equal(active.adminKanban,false)

const area=()=>{
  const data={}
  return {get:async()=>structuredClone(data),set:async entry=>Object.assign(data,structuredClone(entry)),remove:async k=>delete data[k]}
}
const b={app:'gemini',origin:localPanel,path:'https://gemini.google.com/u/2/app/abcdef1234',sala:'ABCDE-FGHIJ',
  cursor:18,tabId:2,vinculo:'original',autor:'Gemini-Web',doc:'old'}
const tab={id:2,url:b.path,status:'complete',discarded:true}
let tabs=[tab],granted=true,grant=b.vinculo
const loads=[]
globalThis.chrome={
  storage:{local:area(),session:area()},
  permissions:{contains:async()=>granted},
  tabs:{get:async()=>tab,query:async()=>tabs,reload:async id=>loads.push(id)},
  scripting:{executeScript:async()=>[{documentId:'restored'}]}
}
try{
  for(let i=0;i<8;i++){
    assert.equal(await probe(b,()=>assert.fail()),'recovering')
    await restorePanel({id:3,discarded:true},localPanel)
  }
  assert.deepEqual(loads,[2,3])
  tab.discarded=false
  assert.equal(await probe(b,async (link,type)=>{
    assert.equal(type,'probe')
    return link.doc==='old'?'detached':'ready'
  }),'ready')
  assert.equal(b.doc,'restored')
  await checkpoint([b],[])
  const pending=await pendingRecovery()
  assert.equal(pending.length,1)
  const run=async()=>{
    const list=[]
    await recover(pending,list,async origin=>async req=>{
      assert.equal(origin,localPanel)
      assert.equal(req.op,'salas_web')
      return {salas:[{sala:b.sala,vinculo:grant,cursor:32}]}
    })
    return list
  }
  tabs=[tab,{...tab,id:3}]
  assert.deepEqual(await run(),[])
  tabs=[tab]
  tab.url=b.path.replace('/u/2/','/u/1/')
  assert.equal(await probe(b,()=>assert.fail()),'changed')
  assert.deepEqual(await run(),[])
  tab.url=b.path
  grant='replaced'
  assert.deepEqual(await run(),[])
  grant=b.vinculo
  granted=false
  assert.deepEqual(await run(),[])
  granted=true
  assert.equal((await run())[0].cursor,18)
  await checkpoint([{...b,paused:true}],[])
  assert.deepEqual(await pendingRecovery(),[])
}finally{delete globalThis.chrome}
console.log('OK descarte, limite de recarga, conversa ambígua, conta, acesso, pausa, sinal vencido e inatividade de 8 horas')
