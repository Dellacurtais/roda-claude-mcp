// Caminhos lógicos da sala. Nenhum nome de pasta vira caminho do PC ou chave R2.
export const driveList=`SELECT f.id,f.nome,f.tamanho,f.autor,f.data,f.sha256,coalesce(l.pasta,'') pasta
  FROM arquivos f LEFT JOIN localizacoes l ON l.arquivo=f.id AND l.sala=f.sala`
export const folderList='SELECT caminho FROM pastas WHERE sala=? ORDER BY caminho'
export const placeFile=`INSERT INTO localizacoes(sala,arquivo,pasta) VALUES(?,?,?)
  ON CONFLICT(arquivo) DO UPDATE SET pasta=excluded.pasta WHERE sala=excluded.sala`
export function pathParts(value,check){
  check(typeof value==='string'&&value.length<=240,'Informe uma pasta do Drive com até 240 caracteres.')
  if(value==='')return []
  const names=value.normalize('NFC').split('/')
  check(names.length<=8&&names.every(s=>s&&s.trim()===s&&s.length<=64&&!/^[.]+$|[<>:"\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s)),
    'Use até 8 níveis de pastas, com nomes de até 64 caracteres separados por /.')
  return names.map((_,i)=>names.slice(0,i+1).join('/'))
}
export function destination(value,folders,check){
  const path=pathParts(value,check).at(-1)||''
  check(!path||folders.includes(path),'A pasta não existe nesta sala. Crie a pasta antes do envio.',404)
  return path
}
export function organize(p,folders,files,actor,manager,check){
  if(p.acao==='criar_pasta'){
    const paths=pathParts(p.pasta,check)
    check(paths.length,'Informe o nome da nova pasta.')
    const fresh=paths.filter(path=>!folders.includes(path))
    check(folders.length+fresh.length<=1000,'Limite de pastas da sala atingido.')
    return {pasta:paths.at(-1),novas:fresh}
  }
  const pasta=destination(p.pasta,folders,check)
  if(p.acao==='excluir_pasta'){
    check(manager,'Apenas o responsável pela sala pode excluir pastas.',403)
    check(pasta&&!folders.some(path=>path.startsWith(pasta+'/'))&&!files.some(f=>f.pasta===pasta),'Só é possível excluir uma pasta vazia.',409)
    return {pasta,excluir:true}
  }
  check(p.acao==='mover','Ação inválida.')
  const ids=p.ids??[p.id]
  check(Array.isArray(ids)&&ids.length>0&&ids.length<=500,'Selecione de 1 a 500 arquivos.')
  const byId=new Map(files.map(f=>[f.id,f]))
  for(const id of ids){
    const f=byId.get(id)
    check(f,'Arquivo fora desta sala.',404)
    check(manager||f.autor===actor,'Você só pode mover os próprios anexos.',403)
  }
  return {pasta,ids:[...new Set(ids)]}
}
export function changes(plan,id){
  if(plan.novas)return plan.novas.map(path=>['INSERT INTO pastas(sala,caminho) VALUES(?,?)',id,path])
  if(plan.excluir)return [['DELETE FROM pastas WHERE sala=? AND caminho=?',id,plan.pasta]]
  return plan.ids.map(file=>plan.pasta?[placeFile,id,file,plan.pasta]:['DELETE FROM localizacoes WHERE sala=? AND arquivo=?',id,file])
}
