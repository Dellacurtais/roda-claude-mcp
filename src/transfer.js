// Contrato fechado. Nenhum nome de tabela/coluna vem diretamente do pedido.
export const tables={
  docs:['id,tipo,titulo,atual','id'],
  revisoes:['doc,versao,conteudo,autor,data,resumo,hash,pai','doc,versao'],
  pastas:['caminho','caminho'],
  arquivos:['id,nome,tamanho,autor,data,sha256','id'],
  localizacoes:['arquivo,pasta','arquivo'],
  mensagens:['id_local,autor,origem,texto,data,tipo,ref,versao,resposta','id_local'],
  cartoes:['id,atividade,responsavel,status,prioridade,detalhes,revisor,versao,atualizado','id'],
  relacoes:['a,b,tipo','a,b,tipo'],
  anexos:['cartao,arquivo','cartao,arquivo'],
  atividade:['cartao,tipo,autor,data,versao,mudancas,comentario,progresso','evento']
}
export const columns=table=>tables[table][0].split(',')
export const asValues=(table,rows)=>rows.map(row=>columns(table).map(k=>row[k]??null))
export const whereRoom=table=>table==='revisoes'?'doc IN (SELECT id FROM docs WHERE sala=?)':'sala=?'
