// Sem logs, sem edição da resposta, sem autorizações. Descarta os demais eventos.
async function main(){
  let size=0
  const pieces=[]
  for await(const piece of process.stdin){
    size+=piece.length
    if(size<=4*1024*1024)pieces.push(piece)
  }
  if(size>4*1024*1024)return
  const event=JSON.parse(Buffer.concat(pieces).toString('utf8'))
  if(event.toolCall?.name==='call_mcp_tool'){
    const a=event.toolCall.args
    const args=typeof a==='string'?JSON.parse(a):a
    if(args?.ServerName!=='roda'||!['entrar','mcp_roda_entrar','mcp__roda__entrar'].includes(args.ToolName))return
  }
  const {autoLink,fromHook}=await import('./autolink.mjs')
  const entry=fromHook(process.argv[2],event)
  if(!entry)return
  const port=process.argv[3]==='--porta'?Number(process.argv[4]):47321
  if(Number.isSafeInteger(port)&&port>=1024&&port<=65535)await autoLink({...entry,url:'http://127.0.0.1:'+port})
}
main().catch(()=>{}).finally(()=>process.stdout.write('{}\n'))
