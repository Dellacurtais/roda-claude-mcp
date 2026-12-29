import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {basename,join} from 'node:path'
import {Problem} from './store.mjs'

// O vínculo é independente da presença. Ele não deve chamar de volta
// alguém que acabou de ser removido pelo anfitrião.
export function muteOnKick(home,room,{autor,origem}){
  const file=join(home,'..','despertar','chamados.sqlite')
  if(basename(home)!=='dados'||!existsSync(file))return
  const alias=autor.normalize('NFC').toLowerCase()
  let db
  try{
    db=new DatabaseSync(file)
    db.exec('PRAGMA busy_timeout=1500; BEGIN IMMEDIATE')
    const b=db.prepare('SELECT target FROM bindings WHERE room=? AND alias=? AND client=?').get(room,alias,origem)
    if(b){
      db.prepare('UPDATE bindings SET enabled=0 WHERE room=? AND target=? AND client=?').run(room,b.target,origem)
      db.prepare("UPDATE log SET result='Cancelado' WHERE room=? AND target=? AND client=? AND result='Pendente no Antigravity'").run(room,b.target,origem)
      db.prepare('UPDATE rooms SET grantTo=NULL,expires=NULL WHERE room=? AND grantTo=?').run(room,alias)
    }
    db.exec('COMMIT')
  }catch{
    if(db?.isTransaction)db.exec('ROLLBACK')
    throw new Problem('Não foi possível silenciar o Despertar. A sessão foi preservada. Tente novamente.',409)
  }finally{db?.close()}
}
