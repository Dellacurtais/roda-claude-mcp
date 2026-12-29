import http from 'node:http'
import fs from 'node:fs'
import {join} from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import {UserError,createEngine,openLedger,insist} from './wake-engine.mjs'
import {providersFor} from './wake-providers.mjs'

const readOnly=new Set(['painel','sala','ler','documentos'])
export function makeReader(url,keyFile){
  async function check(){
    const r=await fetch(url+'/status',{signal:AbortSignal.timeout(2200),redirect:'error'})
    const status=await r.json()
    const key=fs.readFileSync(keyFile,'utf8')
    if(!r.ok||status.roda!==1||status.check!==createHash('sha256').update(key).digest('hex'))throw Error('Instância diferente')
  }
  let until=0
  return async (op,p={})=>{
    if(!readOnly.has(op)||op==='documentos'&&p.acao!=='ler')throw Error('Somente leitura')
    if(until<Date.now()){await check();until=Date.now()+4000}
    const r=await fetch(url+'/api',{method:'POST',headers:{origin:url,'x-roda-ui':'1','content-type':'application/json'},
      redirect:'error',signal:AbortSignal.timeout(4500),body:JSON.stringify({...p,op})})
    if(!r.ok)throw Error('Leitura recusada')
    return r.json()
  }
}
const pages={'/':['wake.html','text/html; charset=utf-8'],'/wake.css':['wake.css','text/css; charset=utf-8'],
  '/wake.js':['wake.js','text/javascript; charset=utf-8'],'/mark.svg':['mark.svg','image/svg+xml'],
  '/inter.woff2':['inter.woff2','font/woff2'],'/jakarta.woff2':['jakarta.woff2','font/woff2']}
export function start({dir,root,home,hub,port=47322,providers=providersFor,clock=Date.now,interval=4500}){
  const host='127.0.0.1',nonce=randomBytes(24).toString('hex')
  const api=makeReader(hub,join(home,'dados','local.key'))
  const cwd=join(home,'despertar')
  let engine,db,timer,origin
  const server=http.createServer(async(req,res)=>{
    const json=(result,code=200)=>{
      res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(result))
    }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'; connect-src 'self'")
    try{
      if('http://'+req.headers.host!==origin||req.headers.origin&&req.headers.origin!==origin)return json({erro:'Origem inválida.'},403)
      const route=req.url
      if(req.method==='GET'&&route==='/status')return json({rodaWake:1})
      if(req.method==='GET'&&Object.hasOwn(pages,route)){
        const [file,type]=pages[route]
        const data=fs.readFileSync(join(dir,'public',file))
        res.writeHead(200,{'Content-Type':type})
        return res.end(route==='/'?data.toString('utf8').replace('NONCE_RODA',nonce):data)
      }
      if(route!=='/api'||req.method!=='POST')return json({erro:'Rota inválida.'},404)
      if(req.headers.origin!==origin||req.headers['x-roda-wake']!==nonce||req.headers['content-type']!=='application/json')
        return json({erro:'Atualize a página do Despertar.'},403)
      const chunks=[]
      let size=0
      for await(const chunk of req){size+=chunk.length;insist(size<=4096,'Pedido muito grande.');chunks.push(chunk)}
      const p=JSON.parse(Buffer.concat(chunks).toString('utf8'))
      return json(await engine.action(p))
    }catch(e){
      if(res.headersSent||res.destroyed)return
      if(e instanceof UserError||e instanceof SyntaxError)return json({erro:e instanceof UserError?e.message:'Pedido inválido.'},400)
      return json({erro:'Não foi possível consultar o Roda. Confira se o painel está aberto.'},503)
    }
  })
  server.once('listening',()=>{
    origin='http://'+host+':'+server.address().port
    fs.mkdirSync(cwd,{recursive:true})
    db=openLedger(join(cwd,'chamados.sqlite'))
    const adapters=providers({root,db,cwd,clock})
    engine=createEngine({db,api,adapters,clock})
    async function loop(){
      if(!server.listening)return
      try{await engine.tick()}catch{}
      if(server.listening)timer=setTimeout(loop,interval).unref()
    }
    if(interval)timer=setTimeout(loop,interval).unref()
  })
  server.once('close',()=>{clearTimeout(timer);db?.db.close()})
  server.listen(port,host)
  return {server,get engine(){return engine},get db(){return db},get origin(){return origin}}
}
