import http from 'node:http'
import {randomBytes,randomInt,timingSafeEqual,createHash} from 'node:crypto'
import fs from 'node:fs'
import {join} from 'node:path'
import {networkInterfaces} from 'node:os'
import QRCode from 'qrcode-terminal/vendor/QRCode/index.js'
import levels from 'qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel.js'

const mins=60000
const cookie='roda_celular'
const token=()=>randomBytes(32).toString('base64url')
const matches=(x,y)=>typeof x==='string'&&typeof y==='string'&&Buffer.byteLength(x)===Buffer.byteLength(y)&&timingSafeEqual(Buffer.from(x),Buffer.from(y))
const assets={
  '/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],
  '/celular.css':['celular.css','text/css; charset=utf-8'],'/celular.js':['celular.js','text/javascript; charset=utf-8'],
  '/mark.svg':['mark.svg','image/svg+xml'],'/ilustra.svg':['ilustra.svg','image/svg+xml'],
  '/inter.woff2':['inter.woff2','font/woff2'],'/jakarta.woff2':['jakarta.woff2','font/woff2']
}
const shared=new Set(['/mark.svg','/inter.woff2','/jakarta.woff2','/celular.css','/celular.js'])
export function currentLAN(ip){
  return Object.values(networkInterfaces()).flat().find(i=>i.family==='IPv4'&&!i.internal&&i.address===ip)
}
export function inSubnet(local,mask,remote){
  const own=local.split('.'),peer=remote.split('.'),bits=mask.split('.')
  return own.length===4&&peer.length===4&&bits.length===4&&bits.every((m,i)=>(+peer[i]&+m)===(+own[i]&+m))
}
function pixels(url){
  const qr=new QRCode(-1,levels.M)
  qr.addData(url);qr.make()
  return qr.modules.map(row=>row.map(on=>on?'1':'0').join(''))
}
async function small(req){
  let size=0,data=[]
  for await(const p of req){size+=p.length;if(size>1024)throw Error('Limite');data.push(p)}
  return JSON.parse(Buffer.concat(data).toString('utf8'))
}
function reply(res,code,data){
  if(res.destroyed||res.writableEnded)return
  if(res.headersSent){res.destroy();return}
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(data))
}
function asset(res,path,type,html){
  res.writeHead(200,{'Content-Type':type})
  res.end(html??fs.readFileSync(path))
}
export function startLAN({ip,mask,dir,home,port=47323,hubPort=47321,listen='0.0.0.0',clock=Date.now,boot}){
  const base='http://127.0.0.1:'+hubPort
  const folder=join(dir,'public')
  const sessions=new Map(),failures=new Map()
  const age=12*60*mins
  let validUntil=0,checking,code,used=false
  function expire(id){
    const s=sessions.get(id)
    if(!s)return
    sessions.delete(id)
    for(const stream of s.requests)stream.destroy()
  }
  function sweep(){
    const now=clock()
    for(const [id,s] of sessions)if(s.until<=now)expire(id)
    for(const [addr,f] of failures)if(f.until<=now)failures.delete(addr)
    if(code&&code.until<=now)code=null
  }
  // O endereço do servidor e os caminhos são fixos. Não repassar cookies,
  // Host, chaves MCP, cabeçalhos de autenticação ou URLs arbitrárias.
  async function checkHub(){
    if(validUntil>clock())return
    if(!checking)checking=(async()=>{
      const status=()=>fetch(base+'/status',{redirect:'error',signal:AbortSignal.timeout(2000)})
      let r
      try{r=await status()}catch(e){
        if(!boot||e.cause?.code!=='ECONNREFUSED')throw e
        await boot()
        r=await status()
      }
      const v=await r.json()
      if(!r.ok||v.roda!==1||!matches(v.check,createHash('sha256').update(fs.readFileSync(join(home,'dados','local.key'))).digest('hex')))throw Error('Servidor inesperado')
      validUntil=clock()+5000
    })().finally(()=>{checking=null})
    await checking
  }
  async function forward(req,res,s,url){
    const stream=url.pathname==='/eventos'
    const size=req.headers['content-length']
    if(!stream&&(!size||!/^\d+$/.test(size)||Number(size)>(url.pathname==='/upload'?50*1024*1024:1024*1024)))
      return reply(res,413,{erro:'Corpo ausente ou acima do limite de envio.'})
    if(s.requests.size>=14)return reply(res,429,{erro:'Muitas operações simultâneas.'})
    try{await checkHub()}catch{return reply(res,503,{erro:'O painel do PC está indisponível.'})}
    if(!sessions.has(s.id))return reply(res,401,{erro:'Acesso encerrado.'})
    const headers={origin:base,'x-roda-ui':'1'}
    if(!stream){
      headers['content-length']=size
      headers['content-type']=url.pathname==='/api'?'application/json':'application/octet-stream'
    }
    const upstream=http.request({host:'127.0.0.1',port:hubPort,path:url.pathname+url.search,method:req.method,headers,agent:false},back=>{
      const out={}
      for(const k of ['content-type','content-length','content-disposition'])if(back.headers[k])out[k]=back.headers[k]
      res.writeHead(back.statusCode,out)
      if(stream)res.flushHeaders()
      back.on('error',()=>res.destroy())
      back.pipe(res)
    })
    s.requests.add(upstream)
    upstream.on('error',()=>{validUntil=0;reply(res,502,{erro:'O Roda não respondeu. Atualize o painel.'})})
    upstream.setTimeout(stream?55000:120000,()=>upstream.destroy())
    res.once('close',()=>{s.requests.delete(upstream);upstream.destroy()})
    req.once('aborted',()=>upstream.destroy())
    req.pipe(upstream)
  }
  const server=http.createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; media-src 'self' blob:; img-src 'self'; style-src 'self' 'unsafe-inline'")
    const ok=a=>reply(res,200,a),deny=()=>reply(res,403,{erro:'Acesso não permitido.'})
    const missing=()=>reply(res,404,{erro:'Página não encontrada.'})
    try{
      const {localAddress:local,remoteAddress:remote,localPort:p}=req.socket
      const computer=local==='127.0.0.1'&&remote==='127.0.0.1'
      if(!computer&&(local!==ip||!inSubnet(ip,mask,remote)))return deny()
      const expected='http://'+local+':'+p
      if(req.headers.host!==local+':'+p||req.headers.origin&&req.headers.origin!==expected)return deny()
      if(req.method!=='GET'&&req.method!=='POST'||!req.url.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\'))return deny()
      const u=new URL(req.url,expected),route=u.pathname,post=req.method==='POST'
      if(u.origin!==expected||post&&req.headers.origin!==expected)return deny()
      sweep()
      if(!post&&shared.has(route))return asset(res,join(folder,assets[route][0]),assets[route][1])
      const key=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)
      const s=sessions.get(key)
      const panel=!computer&&s?.peer===remote
      if(!post&&route==='/'){
        const file=join(folder,panel?'index.html':'celular.html')
        const html=fs.readFileSync(file,'utf8').replace('<head>','<head><meta name="roda-rede" content="'+(computer?'pc':panel?'painel':'login')+'">')
        return asset(res,file,'text/html; charset=utf-8',html)
      }
      const isControl=post&&req.headers['x-roda-celular']==='1'&&req.headers['content-type']==='application/json'
      if(computer){
        if(!isControl||route!=='/controle')return missing()
        const {op}=await small(req)
        if(op==='revogar'){
          for(const id of sessions.keys())expire(id)
          used=false;code=null;failures.clear()
        }
        if(op==='gerar'){
          used=false
          code={pin:String(randomInt(10000000,100000000)),ticket:token(),until:clock()+5*mins}
          failures.clear()
        }
        if(!['ver','gerar','revogar'].includes(op))return deny()
        const address='http://'+ip+':'+p
        return ok({address,used,connected:sessions.size,clients:[...sessions.values()].map(x=>x.peer),
          pin:code?.pin,qr:code?pixels(address+'/#'+code.ticket):undefined,seconds:code?Math.ceil((code.until-clock())/1000):0})
      }
      if(isControl&&route==='/parear'){
        const a=failures.get(remote)||{n:0,until:clock()+mins}
        if(a.n>=5)return reply(res,429,{erro:'Espere um minuto antes de tentar novamente.'})
        const {pin,ticket}=await small(req)
        if(!code||code.until<=clock()||!matches(pin,code.pin)&&!matches(ticket,code.ticket)){
          a.n++;failures.set(remote,a)
          return reply(res,401,{erro:'Código inválido ou expirado. Confira o código atual no PC.'})
        }
        code=null;used=true;failures.clear()
        if(s)expire(key)
        if(sessions.size>=8)expire(sessions.keys().next().value)
        const id=token()
        sessions.set(id,{id,peer:remote,until:clock()+age,requests:new Set()})
        res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; SameSite=Strict; HttpOnly; Max-Age='+age/1000)
        return ok({ok:true})
      }
      if(isControl&&route==='/sair'){
        if(panel)expire(key)
        res.setHeader('Set-Cookie',cookie+'=; Path=/; SameSite=Strict; HttpOnly; Max-Age=0')
        return ok({ok:true})
      }
      if(!post&&route==='/sessao')return panel?ok({ok:true}):reply(res,401,{erro:'Conecte-se novamente.'})
      const read=!post&&(Object.hasOwn(assets,route)||route==='/eventos')
      if(!read&&!(post&&['/api','/upload','/download'].includes(route)))return missing()
      if(!panel)return reply(res,401,{erro:'Conecte o celular novamente pelo painel do PC.'})
      if(read&&route!=='/eventos')return asset(res,join(folder,assets[route][0]),assets[route][1])
      if(post&&req.headers['x-roda-ui']!=='1')return deny()
      if(route==='/eventos'&&req.headers['sec-fetch-site']==='cross-site')return deny()
      await forward(req,res,s,u)
    }catch{reply(res,400,{erro:'Pedido inválido.'})}
  })
  server.maxConnections=100
  const maintenance=setInterval(sweep,15000).unref()
  server.once('close',()=>clearInterval(maintenance))
  server.listen({port,host:listen,exclusive:true})
  return {server,sweep}
}
