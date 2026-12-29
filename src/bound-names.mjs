import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'

// A local conversation may still be linked even after the MCP session left.
// Read only names from this room. The notifier checks its own permissions.
export function boundNames(home,room){
  const file=join(home,'..','despertar','chamados.sqlite')
  if(!existsSync(file))return []
  let db
  try{
    db=new DatabaseSync(file,{readOnly:true})
    return db.prepare('SELECT name FROM bindings WHERE room=?').all(room).map(b=>b.name)
  }catch{return []}finally{db?.close()}
}
