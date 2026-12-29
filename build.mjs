import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import './build.cjs'
mkdirSync('dist',{recursive:true})
copyFileSync('server/oauth-client.js','dist/oauth-client.js')
for(const name of ['mark.svg','ilustra.svg','style.css','inter.woff2','jakarta.woff2','app.js'])
  copyFileSync('public/'+name,'dist/'+name)
writeFileSync('dist/index.html',readFileSync('public/index.html','utf8').replace('<head>','<head><meta name="roda-cloud" content="online">'))
