import {Buffer} from 'node:buffer'
import {check,digest,line,roomCode} from './base.js'
import {tables,asValues,columns,whereRoom} from '../src/transfer.js'
import {pathParts} from '../src/folders.js'

const hash=value=>digest(JSON.stringify(value))
const validHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const validId=value=>typeof value==='string'&&/^[a-f0-9]{16}$/.test(value)
const load=(d,origem)=>d.one('SELECT * FROM importacoes WHERE origem=?',origem)
function validate(m,signature){
  check(m&&hash(m)===signature&&Array.isArray(m.parts)&&m.totais,'Manifesto inválido.')
  line(m.nome,'Nome',50)
  line(m.descricao,'Objetivo',220,true)
  check(Number.isSafeInteger(m.criada)&&Number.isSafeInteger(m.quadro),'Dados da sala inválidos.')
  const counts=Object.fromEntries(Object.keys(tables).map(k=>[k,0]))
  for(const {table,count,offset,hash} of m.parts){
    check(typeof table==='string'&&Object.hasOwn(tables,table)&&validHash(hash)&&offset===counts[table]&&
      Number.isInteger(count)&&count>0&&count<=160,'Lote inválido.')
    counts[table]+=count
  }
  check(Object.keys(tables).every(k=>counts[k]===m.totais[k]),'Manifesto incompleto.')
}
async function open(d,origem,assinatura,m,old){
  validate(m,assinatura)
  if(old?.assinatura===assinatura)return old
  check(!old?.pronta,'Esta sala já foi transferida. A cópia online foi preservada.',409)
  const id=old?.sala||roomCode()
  // Uma nova tentativa após editar a origem substitui apenas a área invisível
  // desta transferência. Arquivos da sala de origem têm IDs e bytes imutáveis.
  const ops=[]
  if(old)ops.push(d.sql("DELETE FROM salas WHERE id=? AND dono='importando' AND arquivada=1",id))
  ops.push(d.sql("INSERT INTO salas(id,nome,descricao,criada,arquivada,dono,quadro) VALUES(?,?,?,?,1,'importando',?)",
    id,m.nome,m.descricao,m.criada,m.quadro),
    d.sql('INSERT INTO importacoes(origem,sala,assinatura,manifesto) VALUES(?,?,?,?)',origem,id,assinatura,JSON.stringify(m)))
  await d.batch(ops)
  return load(d,origem)
}
function insertRows(d,id,part,rows){
  const {table,count}=part
  check(Array.isArray(rows)&&rows.length===count&&hash(rows)===part.hash,'O lote diverge do manifesto.')
  const keys=columns(table)
  for(const r of rows){
    check(Array.isArray(r)&&r.length===keys.length,'Registro inválido.')
    if(table==='pastas')check(pathParts(r[0],check).at(-1)===r[0],'Pasta inválida.')
    if(table==='docs'||table==='arquivos')check(validId(r[0]),'Identificador inválido.')
    if(table==='arquivos')check(validHash(r[5])&&Number.isSafeInteger(r[2])&&r[2]>=0&&r[2]<=50*1024*1024,'Arquivo inválido.')
  }
  const scoped=table!=='revisoes'
  const select=keys.map((_,i)=>"json_extract(value,'$["+i+"]')").join(',')
  const ops=[]
  // A chave global do D1 é compartilhada com outras salas. A cópia local
  // só pode referenciar objetos pertencentes à própria importação.
  const link={revisoes:['docs',0],anexos:['arquivos',1],localizacoes:['arquivos',0]}[table]
  const guard=link?" WHERE json_extract(value,'$["+link[1]+"]') IN (SELECT id FROM "+link[0]+" WHERE sala=?)":''
  ops.push(d.sql('INSERT INTO '+table+'('+(scoped?'sala,':'')+keys.join(',')+') SELECT '+(scoped?'?,':'')+
    select+' FROM json_each(?)'+guard+' ORDER BY CAST(key AS INTEGER)',...(scoped?[id]:[]),JSON.stringify(rows),...(guard?[id]:[])))
  if(table==='mensagens'){
    // As respostas só apontam para mensagens anteriores. Converta os números
    // locais após inserir o lote para incluir respostas dentro do mesmo lote.
    ops.push(d.sql(`UPDATE mensagens AS m SET resposta=(SELECT p.id FROM mensagens p
      WHERE p.sala=m.sala AND p.id_local=m.resposta)
      WHERE m.sala=? AND m.id_local BETWEEN ? AND ? AND m.resposta IS NOT NULL`,id,rows[0][0],rows.at(-1)[0]))
  }
  return ops
}
async function verifyRows(d,id,{table,count,offset,hash:expected}){
  const [fields,order]=tables[table]
  const select=table==='mensagens'?
    fields.replace('resposta','(SELECT p.id_local FROM mensagens p WHERE p.sala=mensagens.sala AND p.id=mensagens.resposta) resposta'):fields
  const rows=await d.all('SELECT '+select+' FROM '+table+' WHERE '+whereRoom(table)+' ORDER BY '+order+' LIMIT ? OFFSET ?',id,count,offset)
  check(rows.length===count&&hash(asValues(table,rows))===expected,'Falha ao conferir '+table+' no destino. A sala de origem foi mantida.',409)
}
function textIndex(d,id){
  // Disponibiliza o histórico para busca textual sem enviar dados antigos à IA.
  const sources=[
    ['mensagem',"CAST(id AS TEXT)","autor||' · '||texto",'mensagens WHERE sala=? AND tipo=\'texto\''],
    ['documento',"doc||'@'||versao","titulo||char(10)||conteudo",'docs JOIN revisoes ON docs.id=doc AND docs.atual=versao WHERE sala=?'],
    ['arquivo','id','nome','arquivos WHERE sala=?'],
    ['cartao','id',"atividade||char(10)||detalhes",'cartoes WHERE sala=?']
  ]
  return sources.map(([tipo,ref,body,from])=>d.sql(`INSERT INTO memoria(id,sala,tipo,ref,texto,data,pendente)
    WITH RECURSIVE blocos(r,t,data,i) AS (
      SELECT ${ref},${body},${tipo==='cartao'?'atualizado':'data'},1 FROM ${from}
      UNION ALL SELECT r,t,data,i+850 FROM blocos WHERE i+949<length(t)
    ) SELECT lower(hex(randomblob(16))),?,?,r,substr(t,i,950),data,0 FROM blocos`,id,id,tipo))
}
async function publish(d,record,m){
  const id=record.sala
  check(record.passo===m.parts.length*2,'Faltam lotes para conferir.',409)
  const names=Object.keys(tables)
  const counts=await d.batch([...names.map(name=>d.sql('SELECT count(*) n FROM '+name+' WHERE '+whereRoom(name),id)),
    d.sql('SELECT count(*) n FROM recebidos WHERE sala=?',id)])
  check(names.every((k,i)=>counts[i].results[0].n===m.totais[k])&&counts.at(-1).results[0].n===m.totais.arquivos,
    'A cópia ainda está incompleta. A sala continua privada.',409)
  // Nenhum post, convite, chamado, credencial ou sessão é reproduzido.
  await d.batch([...textIndex(d,id),
    d.sql("UPDATE salas SET dono='principal',arquivada=0,seq=seq+1 WHERE id=? AND dono='importando'",id),
    d.sql('UPDATE importacoes SET pronta=1 WHERE sala=?',id),
    d.sql('DELETE FROM recebidos WHERE sala=?',id)])
  await d.env.ROOM.getByName('painel').signal(id,'salas').catch(()=>{})
}
// Os lotes de uma mesma origem passam pela fila do objeto de transferência.
export async function transfer(d,{origem,assinatura,acao,manifesto,rows,passo}){
  let record=await load(d,origem)
  if(acao==='abrir')record=await open(d,origem,assinatura,manifesto,record)
  check(record?.assinatura===assinatura,'Transferência desatualizada.',409)
  const {sala}=record
  const ready={sala,assinatura,pronta:true}
  if(record.pronta)return ready
  if(acao==='abrir')return {sala,passo:record.passo,recebidos:(await d.all('SELECT arquivo FROM recebidos WHERE sala=?',sala)).map(r=>r.arquivo)}
  const m=JSON.parse(record.manifesto)
  if(acao==='concluir'){
    await publish(d,record,m)
    return ready
  }
  check(Number.isInteger(passo)&&passo>=0&&passo<=record.passo&&passo<m.parts.length*2,'Lote fora de ordem.',409)
  if(passo<record.passo)return {sala,passo:record.passo}
  const writing=passo<m.parts.length
  check(acao===(writing?'gravar':'conferir'),'Etapa incorreta.',409)
  const part=m.parts[passo%m.parts.length]
  if(!writing)await verifyRows(d,sala,part)
  await d.batch([...(writing?insertRows(d,sala,part,rows):[]),
    d.sql('UPDATE importacoes SET passo=passo+1 WHERE sala=? AND assinatura=? AND passo=?',sala,assinatura,passo)])
  return {sala,passo:passo+1}
}
async function receiveFile(req,d,origem,assinatura,id){
  check(validId(id),'Arquivo inválido.')
  const file=await d.one(`SELECT f.* FROM arquivos f JOIN importacoes i ON f.sala=i.sala
    WHERE i.origem=? AND i.assinatura=? AND i.pronta=0 AND f.id=?`,origem,assinatura,id)
  check(file&&Number(req.headers.get('content-length')??-1)===file.tamanho,'Tamanho ou destino inválido.',409)
  const {sala,sha256}=file,key=sala+'/'+id
  const drive=d.env.DRIVE
  await drive.put(key,req.body||new Uint8Array(),{sha256,httpMetadata:{contentType:'application/octet-stream'}})
  const object=await drive.get(key)
  check(object&&object.size===file.tamanho,'Cópia incompleta no Drive.',409)
  const stream=new crypto.DigestStream('SHA-256')
  await object.body.pipeTo(stream)
  check(Buffer.from(await stream.digest).toString('hex')===sha256,'Conteúdo divergente no Drive.',409)
  await d.run('INSERT OR IGNORE INTO recebidos(sala,arquivo) SELECT sala,? FROM importacoes WHERE origem=? AND assinatura=? AND pronta=0',id,origem,assinatura)
  return {sala,sha256}
}
export async function importRoute(req,d,limited){
  const params=new URL(req.url).searchParams
  const origem=params.get('origem'),assinatura=params.get('assinatura'),acao=params.get('acao')
  check(validHash(origem)&&validHash(assinatura),'Identificação da transferência inválida.')
  if(acao==='arquivo')return Response.json(await receiveFile(req,d,origem,assinatura,params.get('arquivo')))
  const body=await limited(req,1024*1024)
  const out=await d.env.ROOM.getByName('importar-'+origem).transfer({origem,assinatura,acao,manifesto:body.manifesto,passo:body.passo,rows:body.rows})
  return Response.json(out.body,{status:out.status??200})
}
