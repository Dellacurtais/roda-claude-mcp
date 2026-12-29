import {diffLines} from 'diff'
import {check,digest,uid,text,line,update,msg,remember} from './base.js'
const head='SELECT d.id,d.tipo,d.titulo,r.versao,r.autor,r.data,r.resumo,r.hash,r.pai FROM docs d JOIN revisoes r ON d.id=r.doc AND d.atual=r.versao WHERE d.sala=?'
export const docs=(d,id)=>d.all(head+' ORDER BY r.data DESC',id)
export async function documents(d,a,p){
  const id=a.sala
  if(p.acao==='listar')return docs(d,id)
  const creating=p.acao==='criar'
  const current=creating?null:await d.one(head+' AND d.id=?',id,String(p.doc))
  check(creating||current,'Documento não encontrado.',404)
  const doc=current?.id||uid()
  async function revision(n=current?.versao){
    check(Number.isSafeInteger(n)&&n>0,'Revisão inválida.')
    const r=await d.one('SELECT * FROM revisoes WHERE doc=? AND versao=?',doc,n)
    check(r,'Versão não encontrada.',404)
    return {...current,...r,atual:current.versao}
  }
  if(p.acao==='ler')return revision(p.versao)
  if(p.acao==='historico')return d.all('SELECT versao,autor,data,resumo,hash,pai FROM revisoes WHERE doc=? ORDER BY versao DESC',doc)
  if(p.acao==='comparar'){
    const from=p.de===0?{conteudo:'',versao:0}:await revision(p.de),to=await revision(p.ate)
    const chunks=diffLines(from.conteudo,to.conteudo,{maxEditLength:600})??[{removed:true,value:from.conteudo},{added:true,value:to.conteudo}]
    let inseridas=0,removidas=0
    const trechos=chunks.map(c=>{
      const n=c.value.split('\n').length-Number(c.value.endsWith('\n'))
      if(c.added)inseridas+=n
      if(c.removed)removidas+=n
      return {tipo:c.added?'+':c.removed?'-':' ',texto:c.value}
    })
    return {de:from.versao,ate:to.versao,inseridas,removidas,trechos}
  }
  check(['criar','salvar','substituir','restaurar'].includes(p.acao),'Ação inválida.')
  if(current)check(p.base===current.versao,'O documento mudou. Releia a versão atual.',409,{atual:current.versao,autor:current.autor})
  const titulo=current?.titulo||line(p.titulo,'Título',110),tipo=current?.tipo||p.tipo
  check(['Spec','Plano','Requisitos','Nota'].includes(tipo)&&titulo!=='Kanban da sala','Informe o tipo e um título válido. O Kanban tem aba própria.')
  let conteudo=p.conteudo
  const prior=current?await revision():null
  if(p.acao==='restaurar')conteudo=(await revision(p.versao)).conteudo
  if(p.acao==='substituir'){
    const find=text(p.trecho,'Trecho',100000),at=prior.conteudo.indexOf(find)
    check(at>=0&&at===prior.conteudo.lastIndexOf(find),'O trecho deve existir uma única vez.',409)
    conteudo=prior.conteudo.slice(0,at)+text(conteudo,'Conteúdo',100000,true)+prior.conteudo.slice(at+find.length)
  }
  conteudo=text(conteudo,'Conteúdo',100000,true)
  check(prior?.conteudo!==conteudo,'Não há mudanças no texto.')
  const resumo=line(p.resumo||(creating?'Criação do documento':p.acao==='restaurar'?'Restaura a versão '+p.versao:''),'Resumo',180)
  const data=Date.now(),v=(current?.versao||0)+1,pai=current?.hash||null
  const hash=digest(JSON.stringify([doc,v,conteudo,a.autor,data,resumo,pai]))
  await d.batch([creating?d.sql('INSERT INTO docs VALUES(?,?,?,?,?)',doc,id,tipo,titulo,v):d.sql('UPDATE docs SET atual=? WHERE id=? AND atual=?',v,doc,v-1),
    d.sql('INSERT INTO revisoes VALUES(?,?,?,?,?,?,?,?)',doc,v,conteudo,a.autor,data,resumo,hash,pai),
    msg(d,a,titulo+' · '+resumo,'documento',doc,v),remember(d,a,'documento',doc+'@'+v,titulo+' · v'+v+'\n'+conteudo),update(d,id)])
  return {id:doc,tipo,titulo,versao:v,autor:a.autor,data,resumo,hash,pai}
}
