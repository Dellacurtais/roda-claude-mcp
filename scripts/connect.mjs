import {join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs'
const base=process.platform==='win32'?join(homedir(),'AppData','Local','RodaMCP'):join(homedir(),'.local','share','roda-mcp')
const [address,secrets='auth/owner.secret.json',home=join(base,'dados')]=process.argv.slice(2)
const url=new URL(address)
if(url.protocol!=='https:'&&url.hostname!=='127.0.0.1')throw Error('O painel precisa usar HTTPS.')
const file=resolve(home,'cloud.json')
if(existsSync(file))throw Error('Este computador já tem uma configuração de nuvem. O arquivo foi preservado.')
const {admin}=JSON.parse(readFileSync(secrets,'utf8'))
const resp=await fetch(url.origin+'/api',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({op:'registrar_pc'})})
if(!resp.ok)throw Error('Vínculo indisponível. Verifique o endereço e a chave do painel.')
const agents=await resp.json()
if(!['Claude','Antigravity','ChatGPT'].every(c=>agents[c]?.startsWith('roda_')))throw Error('Configuração inesperada.')
mkdirSync(home,{recursive:true})
writeFileSync(file,JSON.stringify({url:url.origin,admin,agents}),{flag:'wx',mode:0o600})
console.log('Este PC pode participar das salas CF-. As salas locais foram preservadas.')
