import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const url=process.env.RODA_TEST_URL
const {admin}=JSON.parse(readFileSync(process.env.RODA_TEST_AUTH))
const api=async(op,sala,args={})=>{
 const r=await fetch(url+'/api',{method:'POST',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({op,sala,...args})})
 const result=await r.json()
 if(!r.ok)throw Error(result.erro)
 return result
}
const room=await api('criar_sala','',{nome:'Teste vetorial '+crypto.randomUUID().slice(0,7)})
try{
 const src=await api('enviar',room.id,{texto:'Uma bússola cor de cobre orienta a expedição no deserto.'})
 console.log('Mensagem temporária criada')
 let ok=false
 for(let n=0;n<16;n++){
   await new Promise(r=>setTimeout(r,5500))
   const r=await api('buscar_contexto',room.id,{consulta:'Qual instrumento serviu para encontrar o caminho na areia?'})
   console.log(n,r.modo,r.resultados.length)
   if(r.resultados.some(row=>row.tipo==='mensagem'&&Number(row.ref)===src.id)){ok=true;break}
 }
 assert.ok(ok)
}finally{
 const {nome,token}=await api('preparar_exclusao',room.id)
 assert.equal(nome,room.nome)
 await api('excluir_sala',room.id,{confirmacao:nome,token})
}
