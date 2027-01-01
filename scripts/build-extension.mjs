import {build} from 'esbuild'
import {zipSync} from 'fflate'
import {mkdirSync,readFileSync,copyFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'

/** One origin per build. Never include a key, a cookie, or a wildcard host. */
export async function buildExtension(origin,folder=resolve('build','Roda-Despertar')){
  const u=new URL(origin)
  const local=u.hostname==='127.0.0.1'&&u.protocol==='http:'&&Number(u.port)>=1024
  if(u.origin!==origin||u.hostname.includes('*')||!local&&(u.port||u.protocol!=='https:'))
    throw Error('Use a origem HTTPS do painel sem barra final, ou http://127.0.0.1:49771 para teste.')
  const match=u.protocol+'//'+u.hostname+'/*'
  const manifest=JSON.parse(readFileSync('extension/manifest.json'))
  manifest.host_permissions=[...new Set([match,'http://127.0.0.1/*'])]
  manifest.content_scripts=[{matches:manifest.host_permissions,js:['panel.js'],run_at:'document_idle'}]
  mkdirSync(folder,{recursive:true})
  const ico=readFileSync('roda.ico')
  for(let i=0;i<ico.readUInt16LE(4);i++){
    const pos=6+i*16,name=manifest.icons[ico[pos]]
    if(!name)continue
    const start=ico.readUInt32LE(pos+12)
    writeFileSync(join(folder,name),ico.subarray(start,start+ico.readUInt32LE(pos+8)))
  }
  for(const f of ['popup.css','popup.html'])copyFileSync('extension/'+f,join(folder,f))
  for(const f of ['mark.svg','inter.woff2','jakarta.woff2'])copyFileSync('public/'+f,join(folder,f))
  copyFileSync('LICENSE',join(folder,'LICENSE'))
  for(const [family,name] of [['inter','inter'],['plus-jakarta-sans','jakarta']]){
    copyFileSync('node_modules/@fontsource-variable/'+family+'/LICENSE',join(folder,'LICENSE-'+name+'.txt'))
  }
  await build({entryPoints:['extension/chat.js','extension/panel.js','extension/worker.js','extension/popup.js'],
    bundle:true,platform:'browser',target:'chrome120',format:'iife',outdir:folder,define:{PANEL_ORIGIN:JSON.stringify(origin)}})
  writeFileSync(join(folder,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
  // Include only the extension bundle. A previous build or a local file
  // accidentally placed in the destination must never reach the download.
  const files=['manifest.json','chat.js','panel.js','worker.js','popup.js','popup.css','popup.html',
    'mark.svg','inter.woff2','jakarta.woff2','LICENSE','LICENSE-inter.txt','LICENSE-jakarta.txt',...Object.values(manifest.icons)]
  const contents=Object.fromEntries(files.map(f=>[f,readFileSync(join(folder,f))]))
  writeFileSync(folder+'.zip',zipSync(contents,{mtime:new Date(2020,0,1)}))
  return folder
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const url=process.argv[2]||'http://127.0.0.1:49771'
  console.log('Roda Despertar · '+url+'\n'+await buildExtension(url))
}
