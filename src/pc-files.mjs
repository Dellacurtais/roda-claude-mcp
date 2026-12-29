import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {createPatch} from 'diff'
import {check,Problem} from './store.mjs'

const cap=512*1024
const hash=b=>createHash('sha256').update(b).digest('hex')
const eq=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b
const inside=(a,b)=>eq(a,b)||eq(a+path.sep,b.slice(0,a.length+1))
const safeSegment=s=>s&&s.length<=150&&/^[\p{L}\p{N}_@() +,#[\]-][\p{L}\p{N}_@() +,#[\].-]*$/u.test(s)&&
  !/[ .]$/.test(s)&&!s.startsWith(' ')&&!/^(?:nul|prn|aux|con|com\d|lpt\d)(?:\.|$)/i.test(s)&&
  !/^(?:node_modules|vendor|AppData|__pycache__|System Volume Information|Windows|Program Files(?: \(x86\))?|ProgramData|roda-privado|dados|auth|(?:cloud|mcp_config|claude_desktop_config|wrangler|.*\.local)\.jsonc?|wrangler\.toml|Acesso privado\.txt|local\.key|id_rsa|id_ed25519|desktop\.ini)$/i.test(s)&&
  !/(?:^|[._ -])(?:secrets?|tokens?|passwords?|credentials?|private|senhas?|credenciais|service[_-]?account|kubeconfig|keystore|env)(?:$|[._ -])/i.test(s)
const textFile=s=>/\.(?:[cm]?[jt]sx?|jsonc?|mdx?|txt|html?|css|scss|sass|less|vue|svelte|astro|xml|svg|ya?ml|toml|ini|sql|py|rb|rs|c|cc|cpp|cs|hpp|h|java|kt|go|php|lua|dart|swift|graphql|gql|csv|tsv|proto|gradle|properties|fs|jsx|csproj|sln|shader|hlsl|feature|razor|cshtml)$/i.test(s)||/^(?:readme|license|makefile)$/i.test(s)
const sensitive=s=>/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|roda_|sk-(?:proj-)?)[\w-]{22,}|(?:api[_-]?key|client[_-]?secret|access[_-]?token|password|private[_-]?key)["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']/i.test(s)
const fileInfo=f=>fs.lstatSync(f,{throwIfNoEntry:false})
export function project(input,home){
  check(typeof input==='string'&&input.length>1&&input.length<710&&path.isAbsolute(input)&&!/^[/\\]{2}/.test(input),'Informe o caminho absoluto de uma pasta local.')
  const root=path.resolve(input),stat=fileInfo(root)
  check(stat?.isDirectory()&&!stat.isSymbolicLink()&&eq(fs.realpathSync.native(root),root),'Escolha uma pasta existente, sem links ou atalhos.')
  const forbidden=[home,path.dirname(home),os.homedir(),process.env.SystemRoot,process.env.ProgramFiles,process.env.ProgramData].filter(Boolean).map(p=>path.resolve(p))
  check(root!==path.parse(root).root&&!forbidden.some(p=>inside(root,p))&&
    ![home,process.env.SystemRoot,process.env.ProgramFiles,process.env.ProgramData].filter(Boolean).some(p=>inside(p,root))&&
    !root.slice(path.parse(root).root.length).split(path.sep).some(p=>p.startsWith('.')||/^(?:AppData|roda-privado)$/i.test(p)),'Escolha uma pasta de projeto sem dados do sistema ou do Roda.')
  return {root,stamp:String(stat.dev)+'/'+String(stat.ino)}
}
export function validateRoot(g,home){
  const {stamp}=project(g.root,home)
  check(g.stamp===stamp,'A pasta mudou. Autorize o projeto novamente no PC.',403)
}
function locate(root,rel,{dir=false,create=false,asset=false}={}){
  check(typeof rel==='string'&&rel.length<385,'Informe um caminho relativo.')
  if(dir&&(!rel||rel==='.'))return root
  const parts=rel.split('/')
  check(parts.every(safeSegment)&&parts.length<=32,'Caminho não permitido. Use / e mantenha o arquivo no projeto.',403)
  check(dir||textFile(parts.at(-1))||asset&&/\.(?:webp|woff2?|png|jpe?g|ico|gif)$/i.test(rel),'Tipo de arquivo indisponível.',403)
  let f=root
  for(const [i,s] of parts.entries()){
    f=path.join(f,s)
    const folder=dir||i<parts.length-1
    let st=fileInfo(f)
    if(!st&&create&&folder){fs.mkdirSync(f);st=fileInfo(f)}
    if(!st&&!folder&&create)return f
    check(st&&!st.isSymbolicLink()&&eq(fs.realpathSync.native(f),f)&&
      (folder?st.isDirectory():st.isFile()&&st.nlink===1),'Caminho ausente ou protegido.',403)
  }
  return f
}
function source(file){
  check(fs.statSync(file).size<=cap,'Arquivo maior que 512 KiB.')
  const buf=fs.readFileSync(file),s=buf.toString('utf8')
  check(!s.includes('\0')&&Buffer.from(s).equals(buf)&&!sensitive(s),'Arquivo binário, protegido ou fora do formato UTF-8.',403)
  return {s,base:hash(buf)}
}
function* scan(root,dir='',recursive=false,assets=false){
  const stack=[dir]
  let seen=0
  while(stack.length){
    const folder=stack.pop()
    for(const d of fs.readdirSync(locate(root,folder,{dir:true}),{withFileTypes:true})){
      if(++seen>12000)throw new Problem('Projeto muito grande. Selecione uma pasta menor.')
      if(!safeSegment(d.name)||d.isSymbolicLink())continue
      const name=folder&&folder!=='.'?folder+'/'+d.name:d.name
      if(d.isDirectory()){
        if(recursive)stack.push(name)
        else yield {caminho:name,pasta:true}
      }else if(d.isFile()&&(textFile(d.name)||assets&&/\.(?:webp|woff2?|png|jpe?g|ico|gif)$/i.test(name))){
        try{
          const file=locate(root,name,{asset:assets})
          yield {caminho:name,bytes:fs.statSync(file).size}
        }catch{}
      }
    }
  }
}
// Copy only approved, bounded regular files. No mounts, parent directory or
// Git metadata reach the container. Do not copy the PC's environment.
export function snapshot(root){
  const files=[]
  let size=0
  for(const e of scan(root,'',true,true)){
    if(e.bytes>2*1024*1024||e.bytes>cap&&textFile(e.caminho))continue
    const file=locate(root,e.caminho,{asset:true})
    let data
    try{data=textFile(e.caminho)?Buffer.from(source(file).s):fs.readFileSync(file)}catch{continue}
    size+=data.length
    check(size<=24*1024*1024&&files.length<3500,'A cópia excede 24 MiB ou 3500 arquivos. Selecione uma pasta menor.')
    files.push([e.caminho,data.toString('base64')])
  }
  return files
}
function git(root,args,soft=false){
  const env={GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_NO_REPLACE_OBJECTS:'1',GIT_OPTIONAL_LOCKS:'0',
    GIT_LITERAL_PATHSPECS:'1',GIT_CEILING_DIRECTORIES:path.dirname(root),GIT_PAGER:'',LANG:'C',PATH:process.env.PATH,
    ...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{})}
  const flags=['--no-pager','-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-c','core.untrackedCache=false','-c','commit.gpgSign=false','-c','submodule.recurse=false']
  const r=spawnSync('git',[...flags,...args],{encoding:'utf8',windowsHide:true,timeout:5000,maxBuffer:1024*1024,cwd:root,env})
  if(soft&&r.status===1)return null
  check(r.status===0,'O Git não concluiu a operação. Confira o repositório no PC.')
  return r.stdout
}
function gitRoot(root){
  const dir=path.join(root,'.git')
  check(fileInfo(dir)?.isDirectory()&&eq(fs.realpathSync.native(dir),dir),'Selecione a raiz de um repositório Git local.')
  check(!git(root,['config','--local','--no-includes','--name-only','--get-regexp','^(include|filter\\.|diff\\..*\\.(command|textconv)|core\\.(worktree|sshcommand)|extensions\\.)'],true),'Este repositório utiliza configurações externas. Use o Git diretamente no PC.')
}
const status=(root,paths=[])=>git(root,['status','--porcelain=v1','-z','--no-renames','--untracked-files=all','--ignore-submodules=all','--',...paths]).split('\0').filter(Boolean)
function changes(g,p){
  const {root}=g
  gitRoot(root)
  if(p.comando==='git_status'){
    const entries=status(root).filter(v=>v.slice(3).split('/').every(safeSegment)&&textFile(v.slice(3)))
    return {alteracoes:entries.slice(0,160).map(v=>({caminho:v.slice(3),estado:v.slice(0,2)})),total:entries.length}
  }
  if(p.comando==='git_log'){
    const lines=git(root,['log','--no-show-signature','--format=%h %s','-n',String(Math.min(30,p.limite||8))]).split('\n')
    return {commits:lines.map(s=>sensitive(s)?'[assunto protegido]':s).join('\n').slice(0,4000)}
  }
  if(p.comando==='git_diff'){
    const file=locate(root,p.caminho),current=source(file).s
    const prior=git(root,['ls-files','--',p.caminho]).trim()?git(root,['show','--no-ext-diff','--no-textconv','HEAD:'+p.caminho]):''
    check(!sensitive(prior),'Versão anterior protegida.')
    const diff=createPatch(p.caminho,prior,current)
    return {diff:diff.slice(0,22000),truncado:diff.length>22000}
  }
  const paths=p.arquivos
  check(Array.isArray(paths)&&paths.length>0&&paths.length<=40&&typeof p.mensagem==='string'&&p.mensagem.trim()&&p.mensagem.length<=160&&!/[\0\r\n]/.test(p.mensagem),'Informe arquivos e uma mensagem de commit em uma linha.')
  const current=git(root,['rev-parse','HEAD']).trim()
  const branch=git(root,['symbolic-ref','--short','HEAD']).trim()
  check(!/^(main|master|trunk|production|prod|release|stable|develop)$/i.test(branch),'Use uma branch de trabalho. A branch principal está protegida.')
  check(!sensitive(p.mensagem),'Mensagem de commit protegida.')
  check(!status(root).some(v=>v[0]!=='?'&&v[0]!==' '),'Há mudanças preparadas no PC. Confira o índice antes do commit.')
  for(const name of paths){
    const item=g.edits.get(name)
    check(item?.head===current&&item.base===source(locate(root,name)).base,'Somente arquivos desta autorização, sem mudanças externas e sobre a mesma base.',409)
  }
  check(!['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply'].some(f=>fs.existsSync(path.join(root,'.git',f))),'Finalize a operação Git em andamento.')
  const identity=['-c','user.name=Roda','-c','user.email=roda@localhost']
  git(root,['add','--intent-to-add','--',...paths])
  git(root,[...identity,'commit','--no-gpg-sign','--only','-m',p.mensagem,'--',...paths])
  g.edits.clear()
  return {commit:git(root,['rev-parse','HEAD']).trim(),branch,arquivos:paths}
}
function save(g,p){
  const {root}=g,create=p.comando==='criar',name=p.caminho
  check(typeof p.conteudo==='string'&&p.conteudo.length<=64000&&!p.conteudo.includes('\0')&&!sensitive(p.conteudo),'Conteúdo inválido ou protegido.')
  const file=locate(root,name,{create})
  check(!create||!fileInfo(file),'Já existe um arquivo neste caminho. Use editar com a versão atual.',409)
  const before=create?null:source(file)
  if(!create)check(p.base&&before.base===p.base,'O arquivo mudou. Leia novamente antes de editar.',409)
  let value=p.conteudo
  if(p.comando==='editar'){
    const key=p.antes
    check(typeof key==='string'&&key&&before.s.indexOf(key)!==-1&&before.s.indexOf(key)===before.s.lastIndexOf(key),'O trecho deve existir uma única vez.',409)
    value=before.s.replace(key,()=>value)
  }
  const bytes=Buffer.from(value)
  check(bytes.length<=cap&&!sensitive(value),'Limite de tamanho ou conteúdo protegido.')
  let head
  if(g.rights.includes('commit')){
    const prior=g.edits.get(name)
    try{
      gitRoot(root)
      if(!status(root,[name]).length)head=git(root,['rev-parse','HEAD']).trim()
      else if(prior&&prior.base===before?.base)head=prior.head
    }catch{}
  }
  if(create)fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600})
  else{
    const tmp=path.join(path.dirname(file),'.roda-'+randomBytes(12).toString('hex'))
    fs.writeFileSync(tmp,bytes,{flag:'wx',mode:fs.statSync(file).mode&0o777})
    try{
      check(source(locate(root,name)).base===p.base,'O arquivo mudou. Releia.',409)
      fs.renameSync(tmp,file)
    }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
  }
  const base=hash(bytes)
  if(head)g.edits.set(name,{base,head})
  else g.edits.delete(name)
  return {caminho:name,base,bytes:bytes.length}
}
export function fileCommand(g,p){
  const {root}=g,cmd=p.comando,n=Math.min(p.limite||100,500),offset=(p.inicio||1)-1
  check(Number.isSafeInteger(offset)&&offset>=0&&Number.isInteger(n)&&n>0,'Intervalo inválido.')
  if(cmd.startsWith('git_'))return changes(g,p)
  if(['criar','editar','substituir'].includes(cmd))return save(g,p)
  if(cmd==='listar'){
    const list=[...scan(root,p.caminho||'')].sort((a,b)=>a.caminho.localeCompare(b.caminho))
    return {arquivos:list.slice(offset,offset+Math.min(n,200)),total:list.length}
  }
  if(cmd==='buscar'){
    check(typeof p.texto==='string'&&p.texto.trim()&&p.texto.length<=240,'Informe texto literal para buscar.')
    const key=p.texto.toLowerCase(),achados=[]
    let bytes=0
    for(const e of scan(root,p.caminho||'',true)){
      if(e.bytes>cap)continue
      if((bytes+=e.bytes)>16*1024*1024)return {achados,truncado:true}
      let lines
      try{lines=source(locate(root,e.caminho)).s.split('\n')}catch{continue}
      for(const [i,s] of lines.entries()){
        if(!s.toLowerCase().includes(key))continue
        achados.push({caminho:e.caminho,linha:i+1,texto:s.slice(0,230)})
        if(achados.length>=Math.min(50,n))return {achados,truncado:true}
      }
    }
    return {achados}
  }
  const {s,base}=source(locate(root,p.caminho))
  if(cmd==='verificar'){
    if(/\.json$/i.test(p.caminho)){
      try{JSON.parse(s);return {valido:true}}catch{return {valido:false,erro:'JSON inválido.'}}
    }
    check(/\.[cm]?js$/i.test(p.caminho),'Use um arquivo .js, .mjs, .cjs ou .json.')
    const r=spawnSync(process.execPath,['--check','--input-type='+(/\.cjs$/i.test(p.caminho)?'commonjs':'module')],{input:s,encoding:'utf8',timeout:4000,windowsHide:true,env:{SystemRoot:process.env.SystemRoot}})
    return {valido:r.status===0,erro:r.status===0?undefined:r.stderr?.split('\n').slice(0,5).join('\n').slice(0,500)}
  }
  check(cmd==='ler','Operação indisponível.')
  const lines=s.split('\n'),selected=lines.slice(offset,offset+n).join('\n')
  return {base,linhas:lines.length,inicio:offset+1,conteudo:selected.slice(0,32000),truncado:selected.length>32000||lines.length>offset+n}
}
