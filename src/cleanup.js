import {createHash,randomBytes} from 'node:crypto'
import {title} from './cards.js'

// The confirmation is bound to a manager, a room, an exact selection and the
// current impact. Unrelated chat traffic does not invalidate it.
export function selection(p,check){
  const {tipo,ids}=p
  check(['arquivo','cartao','documento'].includes(tipo),'Escolha o que excluir.')
  const pattern=tipo==='cartao'?/^K-\d{1,8}$/:/^[a-f0-9]{16}$/
  check(Array.isArray(ids)&&ids.length>0&&ids.length<=(tipo==='arquivo'?500:1)&&
    ids.every(id=>typeof id==='string'&&pattern.test(id))&&new Set(ids).size===ids.length,'Seleção inválida. Escolha até 500 arquivos ou um item.')
  return {tipo,ids:[...ids].sort()}
}
export function preview({tipo,ids},{files=[],docs=[],cards=[]},check){
  const [id]=ids,plan={tipo,ids}
  const missing='O item não existe mais nesta sala. Atualize o painel.'
  if(tipo==='documento'){
    const doc=docs.find(d=>d.id===id)
    check(doc,missing,404)
    check(doc.titulo!==title,'Este documento guarda o histórico do Kanban. Exclua cartões na aba Kanban.',403)
    return {...plan,nome:doc.titulo,versao:doc.versao,hash:doc.hash}
  }
  if(tipo==='cartao'){
    const card=cards.find(c=>c.id===id)
    check(card,missing,404)
    const {atividade,versao,comentarios,anexos,depende_de,bloqueia,relacionados}=card
    return {...plan,nome:atividade,versao,comentarios,anexos:anexos.map(f=>f.id).sort(),
      depende_de:[...depende_de].sort(),bloqueia:[...bloqueia].sort(),relacionados:[...relacionados].sort(),
      afetados:[...new Set([...depende_de,...bloqueia,...relacionados])].sort()}
  }
  const index=new Map(files.map(f=>[f.id,f])),links=new Map(ids.map(id=>[id,[]]))
  for(const c of cards)for(const f of c.anexos)links.get(f.id)?.push(c.id)
  const arquivos=ids.map(id=>{
    const file=index.get(id)
    check(file,missing,404)
    const {nome,pasta,tamanho,sha256}=file
    return {id,nome,pasta,tamanho,sha256,cartoes:links.get(id).sort()}
  })
  return {...plan,arquivos,tamanho:arquivos.reduce((n,f)=>n+f.tamanho,0),
    afetados:[...new Set(arquivos.flatMap(f=>f.cartoes))].sort()}
}
const digest=value=>createHash('sha256').update(value).digest('hex')
export function confirmCleanup(p,plan,scope,tickets,check){
  const now=Date.now(),signature=digest(JSON.stringify([scope,plan]))
  if(p.op==='preparar_limpeza'){
    const token=randomBytes(32).toString('hex')
    tickets.put(digest(token),signature,now+300000,now)
    return {...plan,token}
  }
  check(p.op==='excluir_itens'&&p.confirmacao===true&&typeof p.token==='string','Confirme a exclusão no painel.',403)
  const ticket=tickets.take(digest(p.token))
  check(ticket&&ticket.ate>now&&ticket.assinatura===signature,
    'A seleção ou seus vínculos mudaram, ou a confirmação expirou. Confira os itens novamente.',409)
  return null
}
export const deletedText={documento:'Documento excluído',arquivo:'Arquivo excluído',cartao:'Cartão excluído'}
export const deletedCards="SELECT ref FROM mensagens WHERE sala=? AND tipo='cartao_excluido' ORDER BY id"
