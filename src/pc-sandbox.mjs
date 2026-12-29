import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {snapshot} from './pc-files.mjs'
import {check,Problem} from './store.mjs'

const images={node:'docker.io/library/node:24-bookworm-slim',print:'mcr.microsoft.com/playwright:v1.61.1-jammy'}
// This function is serialized as a constant bootstrap. Project inputs travel
// as data over stdin. No host paths, sockets, npm credentials or mounts.
async function insideContainer(require){
  const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process')
  const {files,op,html,mobile}=JSON.parse(fs.readFileSync(0,'utf8'))
  const root='/tmp/site'
  fs.mkdirSync(root,{recursive:true})
  process.chdir(root)
  for(const [name,value] of files){
    const dest=path.resolve(root,name)
    if(!dest.startsWith(root+'/'))throw Error('Caminho inválido')
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    fs.writeFileSync(dest,Buffer.from(value,'base64'),{flag:'wx'})
  }
  if(op!=='print'){
    const r=cp.spawnSync('npm',op==='teste'?['test']:['run','build'],{stdio:['ignore','inherit','inherit'],timeout:80000})
    process.exitCode=r.status??1
    return
  }
  const mime={html:'text/html',htm:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',svg:'image/svg+xml',json:'application/json',png:'image/png'}
  const server=require('node:http').createServer((req,res)=>{
    try{
      const key=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname)
      const file=path.resolve(root,'.'+key)
      if(!file.startsWith(root+'/')||!fs.statSync(file).isFile())throw Error()
      res.setHeader('Content-Type',mime[path.extname(file).slice(1)]||'application/octet-stream')
      fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res)
    }catch{res.writeHead(404);res.end()}
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const bin='/ms-playwright/'+fs.readdirSync('/ms-playwright').find(v=>v.startsWith('chromium_headless_shell-'))+'/chrome-headless-shell-linux64/chrome-headless-shell'
  const args=['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--user-data-dir=/tmp/chrome','--hide-scrollbars','--virtual-time-budget=2700',
    '--window-size='+(mobile?'390,844':'1440,900'),'--screenshot=/tmp/shot.png',
    'http://127.0.0.1:'+server.address().port+'/'+html.split('/').map(encodeURIComponent).join('/')]
  const child=cp.spawn(bin,args,{stdio:'ignore'})
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve)})
  server.close()
  if(code||!fs.existsSync('/tmp/shot.png'))throw Error('Sem captura')
  process.stdout.write(fs.readFileSync('/tmp/shot.png'))
}
export function sandbox(g,p,signal){
  const photo=p.comando==='print',html=p.caminho||'index.html'
  const files=snapshot(g.root)
  if(photo)check(/\.html?$/i.test(html)&&files.some(([name])=>name===html),'O HTML precisa existir na pasta liberada. Informe o caminho completo a partir da raiz.')
  else check(files.some(([name])=>name==='package.json'),'O projeto precisa de package.json.')
  const tag='roda-pc-'+randomBytes(12).toString('hex')
  const bootstrap='('+insideContainer.toString()+')(require).catch(()=>process.exit(70))'
  const args=['run','--name',tag,'--rm','--pull=never','-i','--network=none','--cap-drop=all','--security-opt=no-new-privileges',
    '--user=1000:1000','--read-only','--tmpfs=/tmp:rw,nosuid,nodev,size=768m','--pids-limit=192','--memory=1536m','--cpus=2','--timeout=100',
    '--env=HOME=/tmp','--env=CI=1','--env=npm_config_offline=true','--entrypoint=node',photo?images.print:images.node,'-e',bootstrap]
  return new Promise((resolve,reject)=>{
    const child=spawn('podman',args,{windowsHide:true,stdio:['pipe','pipe','pipe']})
    let error='',size=0,reason=''
    const chunks=[]
    const stop=(description)=>{
      if(reason)return
      reason=description
      const proc=spawn('podman',['kill',tag],{windowsHide:true,stdio:'ignore',timeout:6000})
      proc.on('error',()=>{})
      child.kill()
    }
    const abort=()=>stop('Execução cancelada.')
    const timer=setTimeout(()=>stop('Limite de tempo atingido.'),105000)
    signal.addEventListener('abort',abort,{once:true})
    child.on('error',()=>{reason='Podman indisponível. A tarefa não foi executada no sistema principal.'})
    child.stderr.on('data',v=>{if(error.length<10000)error+=v.toString().slice(0,10000)})
    child.stdout.on('data',v=>{
      size+=v.length
      if(size<=(photo?4*1024*1024:32000))chunks.push(v)
      else if(photo)stop('A captura excedeu 4 MiB.')
    })
    child.on('close',code=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      if(reason)return reject(new Problem(reason))
      if(code===125||code===126||code===127)return reject(new Problem('Confira se o Podman está ativo e a imagem local está instalada. Nenhuma imagem será baixada automaticamente.'))
      const data=Buffer.concat(chunks)
      if(photo){
        if(code!==0||data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')return reject(new Problem('O navegador isolado não produziu um PNG. Confira a imagem do Playwright.'))
        return resolve({png:data})
      }
      const output=(data.toString('utf8')+'\n'+error).trim().replace(/\x1b\[[\d;]*m/g,'').slice(0,22000)
      resolve({codigo:code,saida:output,truncado:size>32000||output.length>=22000})
    })
    child.stdin.on('error',()=>{})
    child.stdin.end(JSON.stringify({files,op:p.comando,html,mobile:p.perfil==='celular'}))
  })
}
