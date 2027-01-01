import {line} from './base.js'

async function vectors(env,strings){
  const out=await env.AI.run('@cf/baai/bge-m3',{text:strings})
  if(out.data?.length!==strings.length||!out.data?.every(row=>row.length===1024))throw new Error('Modelo de embeddings incompatível.')
  return out.data
}
// The SQL rows are authoritative. Vectorize only stores opaque references.
export async function indexPending(d,id){
  const {AI,MEMORY}=d.env
  if(!MEMORY||!AI)return false
  const rows=await d.all('SELECT id,texto FROM memoria WHERE sala=? AND pendente=1 ORDER BY data LIMIT 12',id)
  if(!rows.length)return false
  const embeddings=await vectors(d.env,rows.map(r=>r.texto))
  await MEMORY.upsert(rows.map((r,i)=>({id:r.id,values:embeddings[i],namespace:id})))
  // A deletion can commit while the embeddings are being generated. In that
  // case the earlier queue entry might already have been consumed.
  const results=await d.batch(rows.map(r=>d.sql('UPDATE memoria SET pendente=0 WHERE sala=? AND id=?',id,r.id)))
  const gone=rows.filter((_,i)=>results[i].meta.changes===0)
  if(gone.length)await d.batch(gone.map(r=>d.sql("INSERT OR IGNORE INTO limpeza VALUES(?,'vetor')",id+'/'+r.id)))
  return rows.length===12||gone.length>0
}
export async function cleanup(d,id){
  const rows=await d.all('SELECT id,tipo FROM limpeza WHERE substr(id,1,?)=? LIMIT 100',id.length+1,id+'/')
  if(!rows.length)return false
  const files=rows.filter(x=>x.tipo==='arquivo').map(x=>x.id)
  const indices=rows.filter(x=>x.tipo==='vetor').map(x=>x.id.split('/')[1])
  if(files.length)await d.env.DRIVE.delete(files)
  if(indices.length&&d.env.MEMORY)await d.env.MEMORY.deleteByIds(indices)
  await d.run('DELETE FROM limpeza WHERE id IN (SELECT value FROM json_each(?))',JSON.stringify(rows.map(x=>x.id)))
  return rows.length===100
}
export async function search(d,id,p){
  const q=line(p.consulta,'Consulta',500)
  let ranked=[]
  if(d.env.MEMORY&&d.env.AI){
    try{
      const [vector]=await vectors(d.env,[q])
      const matches=await d.env.MEMORY.query(vector,{namespace:id,topK:8,returnMetadata:'none'})
      ranked=matches.matches.map(r=>r.id)
    }catch{console.warn('Busca vetorial indisponível')}
  }
  const rows=await d.all(`SELECT id,tipo,ref,texto,data,
  CASE WHEN tipo='documento' THEN (SELECT atual FROM docs WHERE id=substr(memoria.ref,1,16) AND sala=memoria.sala) END AS versao_atual FROM memoria
    WHERE sala=? AND (id IN (SELECT value FROM json_each(?)) OR instr(lower(texto),lower(?))>0)
    ORDER BY CASE WHEN instr(lower(texto),lower(?))>0 THEN 0 ELSE 1 END,data DESC LIMIT 20`,id,JSON.stringify(ranked),q,q)
  const score=row=>row.texto.toLowerCase().includes(q.toLowerCase())?-1:ranked.includes(row.id)?ranked.indexOf(row.id):99
  const resultados=rows.sort((a,b)=>score(a)-score(b)).slice(0,6).map(({id:_,...source})=>({
    ...source,...(source.tipo==='documento'?{versao_antiga:Number(source.ref.split('@')[1])!==source.versao_atual}:{})
  }))
  return {modo:ranked.length?'híbrida':'texto',resultados}
}
