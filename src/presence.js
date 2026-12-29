// Exclusivo da v1. Agrupar uma conexão antiga no painel não altera seu
// nome, suas credenciais, os vínculos de conversa ou a autoria no Kanban.
export function previousConnections(rows,now=Date.now()){
  return new Set(rows.filter(a=>!a.participante&&!a.esperando&&now-a.ativo>10*60000&&
    (a.autor===a.origem||a.origem==='ChatGPT'&&a.autor==='Codex')&&rows.some(b=>
      b.origem===a.origem&&b.autor===a.autor+'-2'&&b.ativo>a.ativo+5*60000)))
}
