import {mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import {resolve,join} from 'node:path'
const dev=process.argv.includes('--local')
const path=resolve(dev?'.':process.argv[2]||'auth')
mkdirSync(path,{mode:0o700,recursive:true})
const admin=randomBytes(32).toString('base64url')
const ADMIN_HASH=createHash('sha256').update(admin).digest('hex')
const files=dev?{'.dev.vars':'ADMIN_HASH='+ADMIN_HASH+'\n','test.local.json':JSON.stringify({admin})}:
  {'worker.secrets.json':JSON.stringify({ADMIN_HASH}),'owner.secret.json':JSON.stringify({admin}),'Acesso privado.txt':admin+'\n'}
for(const k in files)if(existsSync(join(path,k)))throw Error('Há uma chave anterior. Mantenha-a em segurança.')
for(const [k,value] of Object.entries(files))writeFileSync(join(path,k),value,{mode:0o600,flag:'wx'})
console.log(dev?'Chave de teste em test.local.json':'Chave do painel em Acesso privado.txt. Proteja a pasta de credenciais.')
