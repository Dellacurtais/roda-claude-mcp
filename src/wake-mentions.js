import {marked} from 'marked'

const fold=s=>s.normalize('NFC').toLowerCase()
export function callName(value,author,participants){
  if(typeof value!=='string'||!/^@?[\p{L}\p{N}_-]{1,32}$/u.test(value))return null
  const who=fold(value.replace(/^@/,''))
  if(['todos','você','voce','sistema','roda','painel',fold(author)].includes(who))return null
  return participants.find(n=>fold(n)===who)??null
}
export function mentionTarget(text,name){
  if(!name||mentions(text).has(fold(name)))return text
  // Keep the card prefix intact so comments still appear in its history.
  const prefix=text.match(/^\[K-\d{1,8}(?:\s*(?:·|-)\s*\d{1,3}%)?\]\s+/i)?.[0]||''
  return prefix+'@'+name+' '+text.slice(prefix.length)
}
export function mentions(text){
  const result=new Set()
  function visit(nodes){
    for(const node of nodes||[]){
      if(['blockquote','code','codespan','link','image','html','escape','del'].includes(node.type))continue
      if(node.type==='list'){visit(node.items);continue}
      if(node.tokens){visit(node.tokens);continue}
      if(node.type==='text')for(const [,who] of node.text.matchAll(/(?<![\p{L}\p{N}_.@\\-])@([\p{L}\p{N}_-]+)(?![\p{L}\p{N}_@-])/gu))result.add(fold(who))
    }
  }
  visit(marked.lexer(text))
  return result
}
