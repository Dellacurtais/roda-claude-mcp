// This is an ordinary Markdown document. A client already joined to a room can
// read and update it with documentos/editar_documento without changing tools.
const title='Kanban da sala'
const statuses=['A fazer','Em andamento','Em revisão','Concluído']
export const icons=['CircleDashed','CircleDot','Clock','CircleCheckBig']
const levels=['Alta','Normal','Baixa']
const columns='| ID | Atividade | Responsável | Status | Prioridade | Detalhes |'
const marker='| --- | --- | --- | --- | --- | --- |'
const intro=`# Kanban da sala

Uma linha por tarefa. Use o próximo ID K-001, K-002 e assim por diante. Preserve IDs, cabeçalho e demais linhas.
Use @nome ou — para trabalho livre. Status válidos são A fazer, Em andamento, Em revisão, Concluído e Arquivado.
Use prioridade Alta, Normal ou Baixa. Registre pendências e resultados em Detalhes.
Para comentar pelo chat, comece com [K-001] ou [K-001 · 50%] e escreva a atualização.
Preserve as relações abaixo da tabela. Só "Depende de" bloqueia o avanço.
Antes de assumir, leia a revisão atual. Só inicie após confirmar que a atribuição foi salva. Se houver conflito, releia e integre a mudança.

${columns}
${marker}`
const clean=s=>String(s||'').trim().replace(/\r?\n/g,' ↵ ').replaceAll('|','\\|')
const encode=c=>'| '+[c.id,c.name,c.owner?'@'+c.owner:'—',c.status,c.priority,c.detail||'—'].map(clean).join(' | ')+' |'
export function parse(doc){
  const lines=doc.conteudo.split('\n')
  const index=lines.findIndex(l=>l.replace(/\s/g,'')===columns.replace(/\s/g,''))
  if(index<0||!/^(\|\s*:?-{2,}:?\s*){6}\|\s*$/.test(lines[index+1]||''))throw Error('O quadro precisa do cabeçalho e das seis colunas originais.')
  const cards=[]
  let at=index+2
  for(;at<lines.length&&lines[at].trim().startsWith('|');at++){
    const fields=lines[at].trim().slice(1).replace(/\|$/,'').split(/(?<!\\)\|/).map(x=>x.trim().replaceAll('\\|','|').replaceAll(' ↵ ','\n'))
    const [id,name,who,status,priority,note]=fields
    if(fields.length!==6||!/^K-\d{1,8}$/.test(id)||cards.some(c=>c.id===id)||!name||![...statuses,'Arquivado'].includes(status)||!levels.includes(priority))throw Error('Confira a linha '+(at+1)+'. O formato, o ID ou o status do cartão não foi reconhecido.')
    cards.push({id,name,owner:['','-','—','Livre'].includes(who)?'':who.replace(/^@/,''),status,priority,detail:note==='—'?'':note,raw:lines[at],line:at})
  }
  if(lines.slice(at).some(l=>/^\s*\|\s*K-\d/i.test(l)))throw Error('Mantenha todas as tarefas na mesma tabela, sem linhas vazias.')
  const links=[]
  let section=false
  for(let i=at;i<lines.length;i++){
    if(/^#{1,2}\s/.test(lines[i]))section=lines[i].trim()===heading
    if(!section)continue
    const pair=/^-\s+(K-\d{1,8})\s*↔\s*(K-\d{1,8}|drive:[a-f0-9]{16})\s*$/.exec(lines[i])
    if(pair)links.push({left:pair[1],right:pair[2],line:i})
  }
  return {doc,cards,lines,at,links}
}
const empty=()=>parse({conteudo:intro,versao:0})
export {empty,encode,title,statuses,levels}
export const nextNumber=(cards,retired=[])=>[...cards.map(c=>c.id),...retired].reduce((n,id)=>Math.max(n,Number(id.slice(2))+1),1)

const heading='## Relações do Kanban'
export const rev=/(?:^|[\s,;])revisor(?:a)?\s*:\s*@([\p{L}\p{N}_-]+)/iu
export const deps=/(?:^|[\s,;])depende de\s*:\s*(K-\d+(?:\s*,\s*K-\d+)*)/i
export const prerequisite=c=>(c.detail.match(deps)?.[1]||'').toUpperCase().match(/K-\d+/g)||[]
const references=(model,id)=>[...new Set(model.links.flatMap(l=>l.left===id?[l.right]:l.right===id?[l.left]:[]))]
export const related=(model,id)=>references(model,id).filter(k=>k.startsWith('K-'))
export const attachments=(model,id)=>references(model,id).filter(k=>k.startsWith('drive:')).map(k=>k.slice(6))
export const blocks=(model,id)=>model.cards.filter(c=>prerequisite(c).includes(id)).map(c=>c.id)
export function relate(model,id,other,add,files=[]){
  if(id===other)throw Error('Escolha outro cartão.')
  const file=/^drive:[a-f0-9]{16}$/.test(other)
  if(file&&add&&!files.some(f=>'drive:'+f.id===other))throw Error('O arquivo não está no Drive desta sala.')
  if(!(file?[id]:[id,other]).every(k=>model.cards.some(c=>c.id===k)))throw Error('Cartão não encontrado neste quadro.')
  const lines=[...model.lines]
  const matches=model.links.filter(l=>l.left===id&&l.right===other||l.left===other&&l.right===id)
  if(add&&!matches.length){
    let index=lines.findIndex((l,i)=>i>=model.at&&l.trim()===heading)
    if(index<0){lines.push('',heading);index=lines.length-1}
    while(lines[index+1]?.startsWith('- K-'))index++
    lines.splice(index+1,0,'- '+[id,other].sort().join(' ↔ '))
  }else if(!add)for(const l of matches.reverse())lines.splice(l.line,1)
  return lines.join('\n')
}
export function validateCard(cards,card,advancing=false){
  const map=new Map(cards.map(c=>[c.id,c]))
  map.set(card.id,card)
  const seen=new Set(),stack=new Set()
  function visit(id){
    if(seen.has(id))return
    const node=map.get(id)
    if(!node)throw Error('Dependência inexistente '+id+'.')
    if(stack.has(id))throw Error('Dependência circular em '+id+'.')
    stack.add(id)
    for(const k of prerequisite(node))visit(k)
    stack.delete(id);seen.add(id)
  }
  visit(card.id)
  if(advancing&&['Em andamento','Em revisão','Concluído'].includes(card.status)){
    const missing=prerequisite(card).filter(k=>map.get(k)?.status!=='Concluído')
    if(missing.length)throw Error('Aguarde a conclusão de '+missing.join(', ')+'.')
  }
}
export function withDependencies(detail,ids){
  const notes=detail.replace(deps,' ').trim()
  if(deps.test(notes))throw Error('Use uma única lista de dependências.')
  return [notes,ids.length?'Depende de: '+[...new Set(ids)].join(', '):''].filter(Boolean).join('\n')
}
