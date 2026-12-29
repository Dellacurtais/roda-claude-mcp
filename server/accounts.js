import {check,uid,validRoom,digest} from './base.js'
export const principal='principal'
const active="(p.id='principal' OR EXISTS(SELECT 1 FROM convites WHERE pessoa=p.id))"
const team="(p.id='principal' OR EXISTS(SELECT 1 FROM convites WHERE pessoa=p.id AND destino='equipe'))"
const profile=`SELECT p.id,p.login,${team} equipe FROM pessoas p WHERE ${active}`
export const account=(d,id)=>d.one(profile+' AND p.id=?',id)
export const logged=(d,session)=>!session?null:d.one(profile+' AND p.id=(SELECT conta FROM logins WHERE hash=? AND expira>?)',digest(session),Date.now())
export const visibility='(s.dono=? OR (s.equipe=1 AND ?=1) OR EXISTS(SELECT 1 FROM convites WHERE destino=s.id AND pessoa=?))'
export const bindUser=u=>[u.id,Number(u.equipe),u.id]
export const manager=(u,r)=>r.dono===u.id||!!r.equipe&&u.id===principal
export const roomView=(r,u)=>{
  const {dono,...room}=r
  return {...room,propria:dono===u.id,gerenciar:manager(u,r),permiteExcluir:manager(u,r)}
}
export const visibleRoom=(d,id,u)=>d.one('SELECT s.* FROM salas s WHERE s.id=? AND '+visibility,id,...bindUser(u))
export async function roomPeople(d,id){
  return d.all(`SELECT p.login autor FROM pessoas p JOIN salas s ON s.id=?
    WHERE ${active} AND (s.dono=p.id OR (s.equipe=1 AND ${team}) OR
    EXISTS(SELECT 1 FROM convites c WHERE c.destino=s.id AND c.pessoa=p.id))
    ORDER BY s.dono=p.id DESC,p.login`,id)
}
export async function allowKey(d,access,id){
  const user=access&&await account(d,access.conta)
  return !!user&&!!await visibleRoom(d,id,user)
}
export async function issueSession(d,who){
  const value=uid(32),age=7*86400
  await d.batch([d.sql('DELETE FROM logins WHERE expira<=?',Date.now()),
    d.sql('INSERT INTO logins(hash,expira,conta) VALUES(?,?,?)',digest(value),Date.now()+age*1000,who)])
  return 'roda_sid='+value+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+age
}
export async function canInvite(d,u,target){
  check(u,'Entre no painel antes de conferir uma conta.',403)
  if(target==='equipe')check(u.id===principal,'Somente o proprietário gerencia a equipe.',403)
  else{
    const room=validRoom(target)&&await visibleRoom(d,target,u)
    check(room&&manager(u,room),'Você não gerencia essa sala.',403)
  }
}
export async function invitations(d,u,p,lookup){
  const target=p.destino
  await canInvite(d,u,target)
  if(p.op==='convidar_integrante'){
    // Only the owner can see the roster. Pin the invitation to the selected
    // account and membership, never resolve a typed handle to a new GitHub ID.
    check(u.id===principal&&validRoom(target),'Somente o proprietário pode adicionar integrantes a uma sala pessoal.',403)
    check(typeof p.pessoa==='string'&&typeof p.login==='string'&&Number.isSafeInteger(p.criado),'Escolha um integrante da equipe.')
    const added=await d.one(`INSERT INTO convites(pessoa,destino,por,criado)
      SELECT p.id,s.id,s.dono,? FROM pessoas p JOIN convites c ON c.pessoa=p.id JOIN salas s ON s.id=?
      WHERE c.destino='equipe' AND c.criado=? AND p.id=? AND p.login=? AND p.github IS NOT NULL
        AND s.dono=? AND p.id<>s.dono AND s.equipe=0 AND s.arquivada=0
      ON CONFLICT(pessoa,destino) DO NOTHING RETURNING pessoa`,Date.now(),target,p.criado,p.pessoa,p.login,u.id)
    check(added,'A pessoa já tem acesso ou o cadastro mudou. Confira a sala e a equipe.',409)
  }else if(p.op==='convidar_pessoa'||p.op==='consultar_pessoa'){
    const g=await lookup(String(p.login||'').trim().replace(/^@/,''))
    if(p.op==='consultar_pessoa')return {login:g.login,github:String(g.id)}
    check(p.github==null||String(g.id)===p.github,'A conta do GitHub mudou. Confira o perfil novamente.',409)
    const gh=String(g.id)
    check(target!=='equipe'||gh!==String(d.env.GITHUB_OWNER_ID),'O proprietário já tem acesso.')
    const existing=await d.one('SELECT id FROM pessoas WHERE github=?',gh)
    check(!existing||existing.id!==u.id,'Você já tem acesso.')
    if(u.id!==principal)check(existing&&await account(d,existing.id),'O proprietário precisa liberar esta conta no Roda primeiro.',403)
    if(existing&&target!=='equipe'){
      const person=await account(d,existing.id)
      check(!person||!await visibleRoom(d,target,person),'Esta pessoa já tem acesso à sala.')
    }
    await d.batch([
      d.sql('INSERT INTO pessoas(id,github,login) VALUES(?,?,?) ON CONFLICT(github) DO UPDATE SET login=excluded.login',uid(12),gh,g.login),
      d.sql('INSERT OR IGNORE INTO convites(pessoa,destino,por,criado) SELECT id,?,?,? FROM pessoas WHERE github=?',target,u.id,Date.now(),gh)
    ])
  }else if(p.op==='retirar_pessoa'){
    const who=String(p.pessoa)
    check((target!=='equipe'||who!==principal)&&who!==u.id&&await d.one('SELECT 1 FROM convites WHERE destino=? AND pessoa=? AND criado=?',target,who,p.criado),'Convite alterado. Confira a lista.',409)
    // End sessions in rooms the account can no longer enter. Preserve personal data.
    const inactive=`(conta<>'principal' AND NOT EXISTS(SELECT 1 FROM convites WHERE pessoa=?))`
    const lost='SELECT s.id FROM salas s WHERE NOT '+visibility
    const teamAfter=Number(who===principal||target!=='equipe'&&!!await d.one("SELECT 1 FROM convites WHERE pessoa=? AND destino='equipe'",who))
    await d.batch([
      d.sql('DELETE FROM convites WHERE pessoa=? AND destino=? AND criado=?',who,target,p.criado),
      d.sql('DELETE FROM agentes WHERE acesso IN (SELECT id FROM acessos WHERE conta=?) AND sala IN ('+lost+')',
        who,who,teamAfter,who),
      d.sql('DELETE FROM logins WHERE conta=? AND '+inactive,who,who),
      d.sql('DELETE FROM acessos WHERE conta=? AND ('+inactive+' OR sala IN ('+lost+'))',
        who,who,who,teamAfter,who)
    ])
  }
  if(p.op!=='listar_pessoas')await d.env.ROOM.getByName('painel').signal(null,'acessos')
  return d.all(`SELECT p.id,p.login,p.entrou,c.criado FROM convites c JOIN pessoas p ON p.id=c.pessoa WHERE c.destino=? ORDER BY c.criado`,target)
}
