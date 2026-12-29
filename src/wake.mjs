import fs from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {start} from './wake-server.mjs'
import {openLedger} from './wake-engine.mjs'
import {findAgentApi,sidecarStep} from './wake-providers.mjs'

const root=homedir(),dir=dirname(resolve(process.argv[1]))
const home=process.platform==='win32'?join(root,'AppData/Local/RodaMCP'):join(root,'.local/share/roda-mcp')
if(process.argv.includes('--antigravity')){
  const command=findAgentApi(root)
  if(!command||!process.env.ANTIGRAVITY_LS_ADDRESS)throw Error('Inicie este complemento pelo Antigravity App.')
  const cwd=join(home,'despertar')
  fs.mkdirSync(cwd,{recursive:true})
  const db=openLedger(join(cwd,'chamados.sqlite'))
  async function run(){
    try{await sidecarStep({db,command,cwd})}catch{}
    setTimeout(run,1800)
  }
  run()
}else{
  const app=start({dir,root,home,hub:'http://127.0.0.1:47321'})
  app.server.once('error',err=>{if(err.code!=='EADDRINUSE')throw err})
  app.server.once('listening',()=>console.log('Despertar · '+app.origin))
}
