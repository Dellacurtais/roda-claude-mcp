import {check,text,fileName,uid,update,msg,remember} from './base.js'
import {driveList,folderList,placeFile,destination,organize,changes} from '../src/folders.js'
import {Buffer} from 'node:buffer'
export const files=(d,id)=>d.all(driveList+' WHERE f.sala=? ORDER BY f.data DESC',id)
export const folders=async(d,id)=>(await d.all(folderList,id)).map(row=>row.caminho)
export async function upload(env,sala,nome,body,size){
  check(Number.isSafeInteger(size)&&size>=0&&size<=50*1024*1024,'Limite de 50 MB.',413)
  const id=uid(),key=sala+'/'+id
  nome=fileName(nome)
  const out=await env.DRIVE.put(key,body,{httpMetadata:{contentType:'application/octet-stream'}})
  // R2 does not return SHA-256 unless explicitly supplied. Digest the private object as a stream.
  try{
    check(out.size===size,'Envio incompleto.')
    const object=await env.DRIVE.get(key)
    const hash=new crypto.DigestStream('SHA-256')
    await object.body.pipeTo(hash)
    return {id,nome,tamanho:size,sha256:Buffer.from(await hash.digest).toString('hex')}
  }catch(e){await env.DRIVE.delete(key);throw e}
}
export async function add(d,a,f){
  const data=Date.now(),pasta=destination(f.pasta??'',await folders(d,a.sala),check)
  await d.batch([d.sql('INSERT INTO arquivos VALUES(?,?,?,?,?,?,?)',f.id,a.sala,f.nome,f.tamanho,a.autor,data,f.sha256),
    ...(pasta?[d.sql(placeFile,a.sala,f.id,pasta)]:[]),
    msg(d,a,f.nome,'arquivo',f.id),remember(d,a,'arquivo',f.id,f.nome),update(d,a.sala)])
  return {...f,pasta,data,autor:a.autor}
}
export async function drive(d,a,p){
  if(p.acao==='listar_pastas')return folders(d,a.sala)
  if(p.acao==='listar'){
    const list=await files(d,a.sala)
    if(p.pasta===undefined)return list
    const folder=destination(p.pasta,await folders(d,a.sala),check)
    return list.filter(f=>f.pasta===folder)
  }
  if(['criar_pasta','excluir_pasta','mover'].includes(p.acao)){
    const plan=organize(p,await folders(d,a.sala),await files(d,a.sala),a.autor,a.host&&a.adminKanban,check)
    await d.batch([...changes(plan,a.sala).map(q=>d.sql(...q)),update(d,a.sala)])
    return plan
  }
  if(p.acao==='enviar'){
    const raw=text(p.conteudo,'Conteúdo',160000,true)
    if(p.formato==='base64')check(/^[a-zA-Z0-9+/]*={0,2}$/.test(raw)&&raw.length%4===0,'Base64 inválido.')
    const bytes=Buffer.from(raw,p.formato==='base64'?'base64':'utf8')
    const f=await upload(d.env,a.sala,p.nome,bytes,bytes.byteLength)
    try{return await add(d,a,{...f,pasta:p.pasta})}catch(e){await d.env.DRIVE.delete(a.sala+'/'+f.id);throw e}
  }
  check(p.acao==='ler','Na nuvem use listar, enviar ou ler. A pasta de troca é do cliente local.')
  const f=await d.one('SELECT * FROM arquivos WHERE sala=? AND id=?',a.sala,String(p.id))
  check(f,'Arquivo não encontrado.',404)
  const inicio=p.inicio??0
  check(Number.isSafeInteger(inicio)&&inicio>=0&&inicio<=f.tamanho,'Posição inválida.')
  const part=await d.env.DRIVE.get(a.sala+'/'+f.id,{range:{offset:inicio,length:24001}})
  check(part,'Arquivo indisponível.',404)
  const bytes=Buffer.from(await part.arrayBuffer()),enc=p.formato==='base64'?'base64':'utf8'
  let end=Math.min(24000,bytes.length)
  if(enc==='utf8')while(end>0&&(bytes[end]&192)===128)end--
  check(end||inicio===f.tamanho,'Use base64 para conteúdo binário.')
  return {...f,inicio,proximo:inicio+end<f.tamanho?inicio+end:null,conteudo:bytes.toString(enc,0,end)}
}
