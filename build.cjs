const fs=require('node:fs'),path=require('node:path'),builder=require('esbuild')
const deps=process.env.NODE_PATH || path.join(__dirname,'node_modules')
process.chdir(__dirname)
const targets=[
  ['src/main.mjs','roda.cjs','node'],
  ['src/celular.mjs','celular.cjs','node'],
  ['src/join-hook.mjs','vinculo.cjs','node'],
  ['src/wake.mjs','wake.cjs','node'],
  ['src/wake-ui.js','public/wake.js','browser'],
  ['src/browser.js','public/app.js','browser'],
  ['src/install.mjs','instalar.cjs','node']
]
const licenses=new Set()
for(const [input,outfile,platform] of targets){
  if(!fs.existsSync(input))continue
  const meta=builder.buildSync({absWorkingDir:__dirname,entryPoints:[input],bundle:true,target:platform==='node'?'node22.20':'es2022',
    platform,format:platform==='node'?'cjs':'iife',outfile,minify:true,nodePaths:[deps],metafile:true,legalComments:'eof',
    ...(platform==='browser'?{define:{'import.meta.url':'globalThis.location.href'}}:{})})
  for(const input of Object.keys(meta.metafile.inputs)){
    const id=path.resolve(input).split('node_modules'+path.sep).at(-1).split(path.sep)
    if(!input.includes('node_modules'))continue
    const mod=id[0].startsWith('@')?id[0]+'/'+id[1]:id[0]
    licenses.add(mod)
  }
}
for(const [family,out] of [['inter','inter'],['plus-jakarta-sans','jakarta']]){
  const pkg='@fontsource-variable/'+family
  licenses.add(pkg)
  fs.copyFileSync(path.join(deps,pkg,'files',family+'-latin-wght-normal.woff2'),'public/'+out+'.woff2')
}
licenses.add('@cloudflare/workers-oauth-provider')
const attribution=[]
for(const p of [...licenses].sort()){
  const dir=path.join(deps,p)
  if(!fs.existsSync(dir))continue
  const file=fs.readdirSync(dir).find(n=>/^licen[cs]e(\.(md|txt))?$/i.test(n))
  const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json')))
  attribution.push(p+' '+pkg.version+' ('+pkg.license+')\n'+(file?fs.readFileSync(path.join(dir,file),'utf8').replace(/[ \t]+$/gm,''):''))
}
fs.writeFileSync('LICENCAS.txt',attribution.join('\n\n-------------------------------------------\n\n'))
