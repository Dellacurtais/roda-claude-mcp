// Only same-origin audio/video requests with an ephemeral token are handled.
// Bytes stay with the viewer tab. The worker holds no room IDs or file cache.
const prefix='/roda-local-media/'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))

function requestClip(client,key){
  const channel=new MessageChannel()
  return new Promise(resolve=>{
    const finish=data=>{
      clearTimeout(timer)
      channel.port1.close()
      resolve(data)
    }
    const timer=setTimeout(()=>finish(null),7000)
    channel.port1.onmessage=event=>finish(event.data)
    channel.port1.onmessageerror=()=>finish(null)
    client.postMessage({op:'roda.media.v1',key},[channel.port2])
  })
}

async function serveClip(event,key){
  const req=event.request,client=event.clientId&&await self.clients.get(event.clientId)
  if(!client||client.type!=='window'||new URL(client.url).origin!==self.location.origin)return new Response(null,{status:403})
  const data=await requestClip(client,key)
  const headers=new Headers({'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'})
  if(!(data instanceof Blob)||!data.type.startsWith(req.destination+'/'))return new Response(null,{status:404,headers})
  const size=data.size,range=req.headers.get('Range')
  let start=0,end=size-1,status=200
  if(range){
    const match=/^bytes=(\d*)-(\d*)$/i.exec(range)
    if(!match||(!match[1]&&!match[2]))return unsatisfied()
    if(match[1]){
      start=Number(match[1])
      if(match[2])end=Math.min(end,Number(match[2]))
    }else start=Math.max(0,size-Number(match[2]))
    if(start>end||start>=size||!Number.isSafeInteger(start)||!Number.isSafeInteger(end))return unsatisfied()
    headers.set('Content-Range','bytes '+start+'-'+end+'/'+size)
    status=206
  }
  function unsatisfied(){
    headers.set('Content-Range','bytes */'+size)
    return new Response(null,{status:416,headers})
  }
  headers.set('Content-Type',data.type)
  headers.set('Content-Length',String(end-start+1))
  return new Response(data.slice(start,end+1,data.type),{headers,status})
}
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||!['audio','video'].includes(req.destination))return
  const url=new URL(req.url)
  if(url.origin!==self.location.origin||!url.pathname.startsWith(prefix))return
  const key=url.pathname.slice(prefix.length)
  if(/^[a-f0-9-]{36}$/.test(key))event.respondWith(serveClip(event,key))
})
