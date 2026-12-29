import {marked} from 'marked'

const fold=s=>s.normalize('NFC').toLowerCase()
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
