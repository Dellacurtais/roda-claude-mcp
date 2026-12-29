import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {serve,fingerprint} from './hub.mjs'
import {bridge} from './bridge.mjs'

const script=path.resolve(process.argv[1]),dir=path.dirname(script)
const get=(key,defaultValue)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:defaultValue
const basedir=process.platform==='win32'?path.join(os.homedir(),'AppData','Local','RodaMCP'):path.join(os.homedir(),'.local','share','roda-mcp')
const home=path.resolve(get('--dados',path.join(basedir,'dados')))
const port=Number(get('--porta','47321'))
if(!Number.isSafeInteger(port)||port<1024||port>65535)throw Error('Porta inválida')
const url='http://127.0.0.1:'+port
const options={dir,home,port,url}
async function online(){
  const status=await fetch(url+'/status',{signal:AbortSignal.timeout(1000)}).catch(()=>null)
  if(!status)return null
  const json=await status.json().catch(()=>null)
  if(!json?.roda)throw Error('A porta '+port+' está ocupada por outro serviço.')
  const key=fs.readFileSync(path.join(home,'local.key'),'utf8')
  if(json.check!==fingerprint(key))throw Error('A porta pertence a outra instalação do Roda.')
  return key
}
async function ensure(){
  const key=await online()
  if(key)return key
  fs.mkdirSync(home,{recursive:true})
  const log=fs.openSync(path.join(home,'servidor.log'),'a')
  const daemon=spawn(process.execPath,['--disable-warning=ExperimentalWarning',script,'--servidor','--dados',home,'--porta',String(port)],{
    detached:true,windowsHide:true,stdio:['ignore',log,log],cwd:dir
  })
  fs.closeSync(log)
  daemon.unref()
  for(let i=0;i<55;i++){
    await delay(100)
    const key=await online()
    if(key)return key
  }
  throw Error('O servidor não iniciou. Veja o arquivo servidor.log na pasta de dados.')
}
// O complemento é opcional e nunca fica no caminho de uma chamada MCP.
function companion(){
  if(port!==47321||home!==path.join(basedir,'dados'))return
  const extras=['wake.cjs']
  if(fs.existsSync(path.join(basedir,'celular.json')))extras.push('celular.cjs')
  for(const name of extras)try{
    const file=path.join(dir,name)
    if(!fs.existsSync(file))continue
    const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning',file],{detached:true,windowsHide:true,stdio:'ignore',cwd:dir})
    child.once('error',()=>{}).unref()
  }catch{}
}
async function main(){
  if(process.argv.includes('--servidor'))return serve(options).once('listening',companion)
  if(process.argv.includes('--mcp'))return bridge(options,get('--cliente','Agente'),ensure)
  await ensure()
  console.log(url)
  if(process.argv.includes('--abrir')){
    companion()
    const app=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
    spawn(app,[url],{detached:true,stdio:'ignore',windowsHide:true}).unref()
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
