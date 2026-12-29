import {join,dirname,resolve} from 'node:path'
import {homedir} from 'node:os'
import fs from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {startLAN,currentLAN} from './rede.mjs'

const dir=dirname(resolve(process.argv[1]))
const home=join(homedir(),'AppData/Local/RodaMCP')
const file=join(home,'celular.json')
const enable=process.argv.indexOf('--ativar')
function start(){
  if(enable<0&&!fs.existsSync(file))return
  const ip=enable>0?process.argv[enable+1]:JSON.parse(fs.readFileSync(file,'utf8')).ip
  const nic=currentLAN(ip)
  if(!nic||! /^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip))throw Error('Use o IPv4 privado de uma interface ativa deste computador.')
  const boot=()=>promisify(execFile)(process.execPath,['--disable-warning=ExperimentalWarning',join(dir,'roda.cjs')],{cwd:dir,windowsHide:true,timeout:11000})
  const {server}=startLAN({ip,mask:nic.netmask,home,dir,boot})
  server.once('listening',()=>{
    if(enable>0)fs.writeFileSync(file,JSON.stringify({ip})+'\n',{encoding:'utf8'})
    console.log('Pareamento no PC em http://127.0.0.1:47323/ · Celular em http://'+ip+':47323/')
  })
  server.once('error',e=>{
    if(e.code==='EADDRINUSE'){console.error('Porta 47323 em uso. Confira o painel local.');return}
    throw e
  })
}
try{start()}catch(e){console.error(e.message);process.exitCode=1}
