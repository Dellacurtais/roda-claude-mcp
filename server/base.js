import {createHash,randomBytes} from 'node:crypto'
export const digest=value=>createHash('sha256').update(value).digest('hex')
export const uid=(n=8)=>randomBytes(n).toString('hex')
// Stable names preserve all existing ChatGPT grants on upgrade. Only the
// validated OAuth callback or a host action selects a provider.
const chatgpt={app:'chatgpt',title:'ChatGPT',name:'ChatGPT-Web',id:'web-por-id',prefix:'web-'}
const gemini={app:'gemini',title:'Gemini',name:'Gemini-Web',id:'gemini-por-id',prefix:'gemini-'}
const claude={app:'claude',title:'Claude',name:'Claude-Web',id:'claude-por-id',prefix:'claude-'}
const providers=[chatgpt,gemini,claude]
export function webApp(app='chatgpt',who='principal'){
  const info=providers.find(p=>p.app===app)??null
  if(!info||who==='principal')return info
  const suffix='~'+who
  return {...info,id:info.id+suffix,prefix:info.prefix+suffix+'-'}
}
export function webForLink(id){
  const [base,who]=String(id).split('~')
  const info=providers.find(p=>p.id===base)
  return info?webApp(info.app,who):null
}
export const webName=(provider,u)=>u.id==='principal'?provider.name:
  provider.title+'-'+u.login.slice(0,15)+'-'+u.id.slice(0,6)
export const roomCode=()=> 'CF-'+Array.from(randomBytes(10),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('').replace(/^(.{5})/,'$1-')
export const validRoom=id=>typeof id==='string'&&/^CF-[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(id)
export class Problem extends Error{
  constructor(message,status=400,details={}){super(message);this.status=status;this.details=details}
}
export function check(ok,message,status,details){if(!ok)throw new Problem(message,status,details)}
export function text(v,label,max,optional=false){
  check(typeof v==='string'&&(optional||v.trim())&&v.length<=max&&!v.includes('\0'),label+' inválido. Limite de '+max+' caracteres.')
  return v.replace(/\r\n?/g,'\n')
}
export const line=(...args)=>text(...args).trim().replace(/\s+/g,' ').normalize('NFC')
export function name(v){
  const n=line(v,'Nome',32).replace(/^@/,'').replace(/\s+/g,'-')
  check(/^[\p{L}\p{N}_-]+$/u.test(n)&&!/^(voc[eê]|todos|painel|sistema|roda)$/i.test(n),'Escolha um nome de agente válido.')
  return n
}
export function fileName(n){
  n=line(n,'Nome do arquivo',140)
  check(!/[<>:"/\\|?*\x00-\x1f\u202A-\u202E\u2066-\u2069]/.test(n)&&!/[. ]$/.test(n)&&!/^(nul|aux|con|prn|com\d|lpt\d)(\.|$)/i.test(n),'Use um nome simples de arquivo.')
  return n
}
export function failure(e){
  if(e instanceof Problem)return {status:e.status,body:{erro:e.message,...e.details}}
  console.error(JSON.stringify({evento:'falha_roda',tipo:e.name,codigo:e.code}))
  return {status:500,body:{erro:'Falha na operação. Confira o estado da sala antes de repetir.'}}
}
export class Db{
  constructor(env){this.env=env}
  sql(q,...args){return this.env.DB.prepare(q).bind(...args)}
  one(...args){return this.sql(...args).first()}
  async all(...args){return (await this.sql(...args).all()).results}
  run(...args){return this.sql(...args).run()}
  batch(ops){return this.env.DB.batch(ops)}
}
export const host=id=>({sala:id,autor:'Você',origem:'Painel',host:true,adminKanban:true})
export const msg=(d,a,body,tipo='texto',ref=null,v=null,reply=null)=>d.sql(
  'INSERT INTO mensagens(sala,autor,origem,texto,data,tipo,ref,versao,resposta) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id,autor',
  a.sala,a.autor,a.origem,body,Date.now(),tipo,ref,v,reply)
export const update=(d,id,board=false)=>d.sql('UPDATE salas SET seq=seq+1,quadro=quadro+? WHERE id=?',Number(board),id)
// A document and all of its search passages commit together. Include some
// overlap so that decisions close to a boundary remain readable.
export function remember(d,a,tipo,ref,content){
  const blocks=[]
  const chars=Array.from(content)
  for(let start=0;start<chars.length;start+=850){
    blocks.push(chars.slice(start,start+950).join(''))
    if(start+950>=chars.length)break
  }
  const source=tipo==='mensagem'?'(SELECT CAST(max(id) AS TEXT) FROM mensagens WHERE sala=?)':'?'
  return d.sql('INSERT INTO memoria(id,sala,tipo,ref,texto,data) SELECT lower(hex(randomblob(16))),?,?,'+source+',value,? FROM json_each(?)',
    a.sala,tipo,tipo==='mensagem'?a.sala:String(ref),Date.now(),JSON.stringify(blocks))
}
