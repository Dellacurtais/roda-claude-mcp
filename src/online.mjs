import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import fs from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import {fileName,check,MAX_FILE} from './store.mjs'
import {WebSocket} from 'ws'

// Never route a local ID, a local session, an unknown client or a local
// command to the cloud. A remote outage must not create a shadow room.
export const remote=id=>/^CF-[A-Z2-9]{5}-[A-Z2-9]{5}$/i.test(String(id))
export function config(home){
  const file=join(home,'cloud.json')
  if(!existsSync(file))return null
  const c=JSON.parse(readFileSync(file,'utf8')),u=new URL(c.url)
  if(u.origin!==c.url||!(u.protocol==='https:'||u.hostname==='127.0.0.1'))throw Error('Endereço da nuvem inválido.')
  return c
}
export function relay(cfg,route,body,opts={}){
  if(!cfg)throw Error('Este computador ainda não foi vinculado à nuvem.')
  const headers={Authorization:'Bearer '+cfg.admin,'Content-Type':route==='/api'?'application/json':'application/octet-stream'}
  return fetch(cfg.url+route,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(route==='/api'?12000:120000),...opts})
}
export async function onlineTool(home,client,op,args,signal){
  const cfg=config(home)
  const key=cfg?.agents?.[client==='Codex'?'ChatGPT':client]
  if(typeof key!=='string')throw Error('Este cliente não está vinculado ao Roda Cloud.')
  if(op==='drive'&&['pasta','baixar','importar'].includes(args.acao)){
    const {sessao,acao}=args,sala=sessao.split('.')[0]
    check(remote(sala),'Sala inválida.')
    const session=await onlineTool(home,client,'sala',{sessao},signal)
    if(session.isError)return session
    const summary=JSON.parse(session.content[0].text)
    const folder=join(home,'trocas',sala)
    fs.mkdirSync(folder,{recursive:true})
    check(fs.realpathSync(folder)===join(fs.realpathSync(home),'trocas',sala),'Pasta de troca inválida.')
    const answer=v=>({content:[{type:'text',text:JSON.stringify(v)}]})
    if(acao==='pasta')return answer({pasta:folder})
    const headers={Authorization:'Bearer '+key,'x-roda-session':sessao}
    if(acao==='importar'){
      const nome=fileName(args.nome),src=join(folder,nome),st=fs.lstatSync(src,{throwIfNoEntry:false})
      check(st?.isFile()&&st.nlink===1&&st.size<=MAX_FILE&&fs.realpathSync(src)===src,'Use um arquivo normal de até 50 MB na pasta de troca, sem links.')
      const r=await fetch(cfg.url+'/upload?'+new URLSearchParams({sala,nome,pasta:args.pasta??''}),{method:'POST',headers,body:readFileSync(src),signal,redirect:'error'})
      const file=await r.json()
      check(r.ok,file.erro)
      return answer(file)
    }
    const f=summary.arquivos.find(f=>f.id===args.id)
    check(f&&f.tamanho<=MAX_FILE,'Arquivo inválido.')
    const dest=join(folder,randomBytes(8).toString('hex')+'-'+fileName(f.nome))
    const r=await fetch(cfg.url+'/download?'+new URLSearchParams({sala,id:f.id}),{method:'POST',headers,signal,redirect:'error'})
    check(r.ok&&Number(r.headers.get('content-length'))===f.tamanho,'Falha na leitura.')
    const bytes=Buffer.from(await r.arrayBuffer())
    check(createHash('sha256').update(bytes).digest('hex')===f.sha256,'Integridade do arquivo divergente.')
    fs.writeFileSync(dest,bytes,{flag:'wx'})
    return answer({copia:dest,sha256:f.sha256})
  }
  const r=await fetch(cfg.url+'/mcp',{method:'POST',redirect:'error',signal,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:op,arguments:args}})})
  const data=await r.json()
  if(!r.ok||!data.result)throw Error(data.erro||data.error?.message||'MCP online indisponível.')
  return data.result
}
export function watch(cfg,onEvent){
  let ws,retry,delay=2000,stopped=false
  function connect(){
    if(stopped)return
    ws=new WebSocket(cfg.url.replace(/^http/,'ws')+'/eventos',{headers:{Authorization:'Bearer '+cfg.admin},maxPayload:1024,handshakeTimeout:8000})
    ws.on('error',()=>{})
    ws.on('open',()=>{delay=2000;onEvent('','salas')})
    ws.on('message',data=>{
      try{
        const {sala,what}=JSON.parse(data.toString())
        if(what==='atualizar')onEvent('','salas')
        else if(remote(sala))onEvent(sala,what)
      }catch{}
    })
    ws.on('close',()=>{if(!stopped){retry=setTimeout(connect,delay);delay=Math.min(60000,delay*2)}})
  }
  connect()
  return ()=>{stopped=true;clearTimeout(retry);ws?.terminate()}
}
