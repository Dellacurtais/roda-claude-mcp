import {readdirSync,readFileSync as read,writeFileSync as write,existsSync as exists,copyFileSync as copy,mkdirSync as mkdir,renameSync as move,constants,mkdtempSync,rmSync} from 'node:fs'
import {isDeepStrictEqual as equals} from 'node:util'
import {homedir,tmpdir} from 'node:os'
import {join,dirname,resolve,basename} from 'node:path'
import {parse} from '@iarna/toml'
import {randomBytes} from 'node:crypto'

const dir=dirname(resolve(process.argv[1]))
const args=process.argv.slice(2),trial=args.includes('--ensaio'),disconnect=args.includes('--desconectar'),verify=args.includes('--conferir')
const root=trial?mkdtempSync(join(tmpdir(),'roda-installer-')):homedir()
const local=join(root,'AppData','Local')
const target=join(local,'RodaMCP')
const program=join(target,'roda.cjs')
const dataDir=join(local,'Claude-Data')
const stores=exists(dataDir)?readdirSync(dataDir,{withFileTypes:true}).filter(d=>d.isDirectory()&&d.name.startsWith('claude_')).map(d=>join(dataDir,d.name)):[]
const claude=trial?join(dataDir,'claude_trial'):stores.find(d=>exists(join(d,'claude_desktop_config.json')))??stores[0]??join(root,'AppData','Roaming','Claude')
const configs=[
  ['Claude',join(claude,'claude_desktop_config.json')],
  ['Antigravity',join(root,'.gemini','config','mcp_config.json')],
  ['ChatGPT',join(root,'.codex','config.toml')]
]
const stamp=new Date().toISOString().replace(/[:.]/g,'-')
const readIf=file=>exists(file)?read(file,'utf8'):''
function valid(ok,message){if(!ok)throw Error(message)}
function decoded(data,toml){
  const str=data.replace(/^\uFEFF/,'')
  try{return toml?parse(str):JSON.parse(str||'{}')}catch{throw Error('Configuração inválida. O arquivo foi preservado.')}
}
function plan([name,file],remove=disconnect){
  const toml=file.endsWith('.toml')
  const key=toml?'mcp_servers':'mcpServers'
  const before=readIf(file)
  const parsed=decoded(before,toml)
  const nl=before.includes('\r\n')?'\r\n':'\n'
  const entry={command:process.execPath,args:['--disable-warning=ExperimentalWarning',program,'--mcp','--cliente',name]}
  if(toml)Object.assign(entry,{startup_timeout_sec:20,tool_timeout_sec:65})
  const old=parsed[key]?.roda
  // O painel do Codex grava a opção padrão ao reativar o MCP.
  if(toml&&old?.enabled===true)entry.enabled=true
  if(old&&!equals(old,entry))throw Error(name+' já tem outra entrada chamada roda. Nenhuma configuração foi sobrescrita.')
  const count=Object.keys(parsed[key]||{}).length
  if(remove?!old:!!old)return {name,file,before,after:before,count}
  let after
  if(toml){
    const stanza=['[mcp_servers.roda]','command = '+JSON.stringify(entry.command),'args = '+JSON.stringify(entry.args),'startup_timeout_sec = 20','tool_timeout_sec = 65',...(entry.enabled?['enabled = true']:[]),''].join(nl)
    if(remove){
      valid(before.includes(stanza),'O bloco TOML foi modificado. Preservei a configuração.')
      after=before.replace(stanza,'')
    }else after=before+(before.length&&!before.endsWith('\n')?nl:'')+nl+stanza
  }else if(remove){
    const next=JSON.parse(JSON.stringify(parsed))
    delete next.mcpServers.roda
    after=JSON.stringify(next,null,2).replaceAll('\n',nl)+nl
  }else if(parsed.mcpServers){
    valid(!Array.isArray(parsed.mcpServers)&&typeof parsed.mcpServers==='object','Lista de servidores inválida.')
    const piece=JSON.stringify(entry,null,2).replaceAll('\n',nl+'    ')
    after=before.replace(/"mcpServers"\s*:\s*\{/,start=>start+nl+'    "roda": '+piece+(count?',':nl+'  '))
  }else after=JSON.stringify({...parsed,mcpServers:{roda:entry}},null,2).replaceAll('\n',nl)+nl
  const result=decoded(after,toml)
  if(remove)delete parsed[key].roda
  else {
    valid(equals(result[key]?.roda,entry),'Não foi possível validar a nova entrada.')
    delete result[key].roda
    if(!parsed[key])delete result[key]
  }
  valid(equals(parsed,result),'O teste de preservação das configurações não passou. Operação cancelada.')
  return {name,file,before,after,count}
}
function replace(file,before,after){
  const temp=file+'.roda-'+randomBytes(5).toString('hex')+'.tmp'
  mkdir(dirname(file),{recursive:true})
  write(temp,after,{flag:'wx'})
  valid(readIf(file)===before,'O aplicativo acabou de alterar o arquivo. Tente outra vez.')
  move(temp,file)
}
function apply(plans){
  const done=[]
  try{
    for(const {name,file,before,after,count} of plans){
      if(before===after){console.log(name+' · sem alterações');continue}
      const backup=file+'.bak-roda-'+stamp
      if(exists(file))copy(file,backup,constants.COPYFILE_EXCL)
      replace(file,before,after)
      done.push({file,after,before})
      valid(read(file,'utf8')===after,'Falha ao verificar o arquivo salvo.')
      console.log(name+' · '+file+' · '+count+' servidores anteriores')
    }
  }catch(e){
    for(const d of done.reverse())if(readIf(d.file)===d.after)replace(d.file,d.after,d.before)
    throw e
  }
}
const runtime=['roda.cjs','wake.cjs','vinculo.cjs','celular.cjs','LICENCAS.txt','public/celular.html','public/celular.css','public/celular.js','public/wake.html','public/wake.css','public/wake.js','public/app.js','public/ilustra.svg','public/index.html','public/mark.svg','public/style.css','public/inter.woff2','public/jakarta.woff2']
const watchers=[
  ['Claude',join(root,'.claude','settings.json')],
  ['ChatGPT',join(root,'.codex','hooks.json')],
  ['Antigravity',join(root,'.gemini','config','hooks.json')]
]
function hookPlan([client,file],remove=disconnect){
  const before=readIf(file),cfg=decoded(before,false)
  const native=client==='Antigravity'
  const normalized=p=>native?p:p.replaceAll('\\','/')
  const exe=normalized(process.execPath),script=normalized(join(target,'vinculo.cjs'))
  valid(!/[`$%"\r\n]/.test(exe+script),'Caminho incompatível com o interpretador do cliente.')
  const bin=/^[\w.:/\\-]+$/.test(exe)?exe:'"'+exe+'"'
  const command=bin+' --disable-warning=ExperimentalWarning "'+script+'" '+client
  const entry={matcher:native?'^(call_mcp_tool|mcp_roda_entrar|mcp__roda__entrar)$':'^mcp__roda__entrar$',
    hooks:[{type:'command',command,timeout:8,...(native?{}:{async:true})}]}
  const key=native?'roda-vinculo':'hooks',current=cfg[key]?.PostToolUse||[]
  valid(Array.isArray(current)&&(!cfg[key]||typeof cfg[key]==='object'&&!Array.isArray(cfg[key])),'Configuração de eventos inválida. Arquivo preservado.')
  const has=current.some(h=>equals(h,entry))
  const name=client+' · vínculo',count=current.length
  if(has!==remove)return {name,file,before,after:before,count}
  const next=structuredClone(cfg)
  if(remove){
    next[key].PostToolUse=current.filter(h=>!equals(h,entry))
    if(!next[key].PostToolUse.length)delete next[key].PostToolUse
    if(!Object.keys(next[key]).length)delete next[key]
  }else{
    valid(!native||!cfg[key],'Já existe outro evento roda-vinculo no Antigravity.')
    valid(!current.some(h=>h.hooks?.some(t=>t.command?.includes('vinculo.cjs'))),'Já existe um vínculo com outro comando. Configuração preservada.')
    next[key]??={}
    next[key].PostToolUse=[...current,entry]
  }
  let after=JSON.stringify(next,null,2)+'\n'
  if(!remove&&!cfg[key]&&Object.keys(cfg).length){
    const part=JSON.stringify({[key]:next[key]},null,2).slice(1,-2)
    after=before.replace('{',()=>'{'+part+',')
  }
  valid(equals(decoded(after,false),next),'O teste de preservação de eventos falhou.')
  return {name,file,before,after,count}
}
function sidecar(){
  const file=join(root,'.gemini','config','sidecars','roda-wake','sidecar.json')
  const before=readIf(file)
  const settings={command:process.execPath,args:['--disable-warning=ExperimentalWarning',join(target,'wake.cjs'),'--antigravity']}
  valid(!exists(file)||before&&equals(decoded(before,false),settings),'Já há outro sidecar roda-wake. Preservado.')
  if(verify){valid(!!before,'Sidecar do Antigravity ausente.');return}
  if(before)return
  valid(exists(join(target,'wake.cjs')),'Instale o Despertar primeiro.')
  mkdir(dirname(file),{recursive:true})
  write(file,JSON.stringify(settings,null,2)+'\n',{flag:'wx'})
  console.log('Sidecar roda-wake instalado. Confira Automações no Antigravity App.')
}
function installation(){
  if(args.includes('--ponte-antigravity')&&!trial&&!verify&&!disconnect)return sidecar()
  if(args.includes('--somente-vinculos')&&!trial&&!verify&&!disconnect){
    valid(exists(join(target,'roda-install-v1'))&&read(join(target,'vinculo.cjs')).equals(read(join(dir,'vinculo.cjs'))),'Instale o complemento de vínculo primeiro.')
    return apply(watchers.map(w=>hookPlan(w)))
  }
  if(trial){
    for(const [name,file] of configs){
      mkdir(dirname(file),{recursive:true})
      const fixture=name==='ChatGPT'?'[mcp_servers.anterior]\ncommand = "outro.exe"\n[usuario]\nnome = "Ação"\n':
       JSON.stringify({mcpServers:name==='Claude'?{}:{anterior:{command:'outro.exe'}},preferences:{pt:'Olá'}},null,2)
      write(file,fixture)
    }
  }
  const plans=[...configs.map(c=>plan(c)),...watchers.map(w=>hookPlan(w))]
  if(verify){
    for(const p of plans){
      valid(p.before===p.after,p.name+' ainda não configurado.')
      console.log(p.name+' · configuração OK')
    }
    for(const file of runtime)valid(read(join(dir,file)).equals(read(join(target,file))),'Versão local diferente em '+file)
    sidecar()
    return
  }
  if(!disconnect){
    valid(!exists(target)||exists(join(target,'roda-install-v1')),'A pasta de destino já contém outra instalação.')
    mkdir(join(target,'public'),{recursive:true})
    write(join(target,'roda-install-v1'),'Roda MCP 1.0.0\n')
    for(const file of runtime)copy(join(dir,file),join(target,file))
  }
  apply(plans)
  if(!disconnect)sidecar()
  if(trial){
    sidecar()
    for(const p of configs.map(c=>plan(c)))valid(p.before===p.after,'Instalação repetida alterou dados.')
    for(const w of watchers){
      const same=hookPlan(w),removed=hookPlan(w,true)
      valid(same.before===same.after&&equals(decoded(removed.after,false),decoded(plans.find(p=>p.file===w[1]).before,false)),'Falha ao testar os eventos de vínculo.')
    }
    for(const [name,file] of configs){
      const p=plan([name,file],true)
      valid(equals(decoded(p.after,file.endsWith('toml')),decoded(plans.find(a=>a.name===name).before,file.endsWith('toml'))),'Restauração inválida.')
    }
    console.log('Ensaio aprovado.')
  }else console.log(disconnect?'MCP desconectado. Dados mantidos.':'Roda instalado em '+target)
}
try{
  valid(process.platform==='win32','Este instalador é para Windows.')
  valid(trial||verify||disconnect||args.includes('--instalar')||args.includes('--ponte-antigravity')||args.includes('--somente-vinculos'),'Use --instalar, --conferir ou --desconectar.')
  installation()
}catch(e){console.error(e.message);process.exitCode=1}
finally{
  if(trial&&dirname(root)===resolve(tmpdir())&&basename(root).startsWith('roda-installer-'))rmSync(root,{recursive:true,force:true})
}
