import {copyFileSync,mkdirSync,readFileSync,writeFileSync,existsSync,unlinkSync} from 'node:fs'
import './build.cjs'
mkdirSync('dist',{recursive:true})
copyFileSync('server/oauth-client.js','dist/oauth-client.js')
for(const name of ['mark.svg','ilustra.svg','style.css','inter.woff2','jakarta.woff2','app.js'])
  copyFileSync('public/'+name,'dist/'+name)
const origin=process.argv[2]||process.env.RODA_WEB_ORIGIN
const zip='dist/Roda-Despertar.zip'
let meta='<meta name="roda-cloud" content="online">'
if(origin){
  const {buildExtension}=await import('./scripts/build-extension.mjs')
  const folder=await buildExtension(origin)
  copyFileSync(folder+'.zip',zip)
  meta+='<meta name="roda-extensao" content="'+new URL(origin).origin+'">'
}else if(existsSync(zip))unlinkSync(zip)
writeFileSync('dist/index.html',readFileSync('public/index.html','utf8').replace('<head>','<head>'+meta))
