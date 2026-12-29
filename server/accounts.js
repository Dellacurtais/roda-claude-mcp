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
export const ghHeaders={'User-Agent':'Roda-Cloud','Accept':'application/vnd.github+json'}
const loginPattern=/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i
async function lookup(login){
  check(loginPattern.test(login),'Informe um usuário do GitHub.')
  const r=await fetch('https://api.github.com/users/'+encodeURIComponent(login),{headers:ghHeaders,redirect:'error'})
  check(r.ok,r.status===404?'Usuário não encontrado no GitHub.':'Não foi possível consultar o GitHub. Tente novamente mais tarde.',r.status===404?404:503)
  const u=await r.json()
  check(u.type==='User'&&Number.isSafeInteger(u.id)&&u.login.toLowerCase()===login.toLowerCase(),'Use uma conta pessoal do GitHub.')
  return u
}
export async function invitations(d,u,p){
  const target=p.destino
  if(target==='equipe')check(u.id===principal,'Somente o proprietário gerencia a equipe.',403)
  else{
    const room=validRoom(target)&&await visibleRoom(d,target,u)
    check(room&&manager(u,room),'Você não gerencia essa sala.',403)
  }
  if(p.op==='convidar_pessoa'){
    const g=await lookup(String(p.login||'').trim().replace(/^@/,''))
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
