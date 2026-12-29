// Full stdio sessions, optional Workers emulator, isolated project and real PC permissions UI.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join,resolve} from 'node:path'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn,execFileSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {chromium} from 'playwright-core'
const cloud=process.argv.includes('--cloud'),pod=process.argv.includes('--podman'),ui=process.argv.includes('--ui')
const tmp=fs.mkdtempSync(resolve('roda-pc-test-')),home=join(tmp,'data'),pasta=join(tmp,'site')
const app=resolve('roda.cjs'),clients=[],webRooms=[]
const remote='http://127.0.0.1:49771'
const listener=createServer().listen(0,'127.0.0.1')
await once(listener,'listening')
const port=listener.address().port,url='http://127.0.0.1:'+port
listener.close()
const args=['--dados',home,'--porta',String(port)]
let srv,browser
async function post(path,body,status=200,origin=url){
  const r=await fetch(url+path,{method:'POST',headers:{'X-Roda-UI':'1','Content-Type':'application/json',origin},body:JSON.stringify(body)})
  const out=await r.json()
  assert.equal(r.status,status,body.op+' '+r.status+' '+(out.erro||''))
  return out
}
const control=(sala,op='estado',data={},status)=>post('/pc',{sala,op,...data},status)
const panel=(op,data={})=>post('/api',{op,...data})
async function agent(name){
  const client=new Client({name,version:'1'})
  clients.push(client)
  await client.connect(new StdioClientTransport({command:process.execPath,args:['--disable-warning=ExperimentalWarning',app,'--mcp','--cliente',name,...args]}))
  const tools=(await client.listTools()).tools
  assert.equal(tools.length,14)
  assert.ok(tools.find(t=>t.name==='exec_command').annotations.destructiveHint)
  return async (name,data,err=false)=>{
    const r=await client.callTool({name,arguments:data})
    assert.equal(!!r.isError,err,name+' '+(data.comando||'')+' '+(!err?r.content[0].text.slice(0,220):''))
    return JSON.parse(r.content[0].text)
  }
}
const git=(...a)=>execFileSync('git',a,{cwd:pasta,encoding:'utf8',windowsHide:true}).trim()
async function suite(cloudRoom){
  const extra=cloudRoom?{destino:'nuvem'}:{}
  async function create(nome){
    const r=await panel('criar_sala',{nome,...extra})
    if(cloudRoom)webRooms.push(r)
    return r.id
  }
  const sala=await create('Ponte '+(cloudRoom?'cloud':'local')),other=await create('Controle')
  const who=await agent('Claude'),guest=await agent('Antigravity')
  const {sessao}=await who('entrar',{sala}),outside=await who('entrar',{sala:other})
  const b=await guest('entrar',{sala})
  const cmd=(comando,data={},err=false)=>who('exec_command',{sessao,comando,...data},err)
  const perms=()=>who('help_command',{sessao})
  const read=()=>cmd('ler',{caminho:'index.html'})
  assert.deepEqual((await perms()).comandos,{})
  await cmd('listar',{},true)
  await post('/pc',{sala,op:'estado'},403,'https://example.org')
  const a=(await control(sala)).agentes.find(a=>a.autor==='Claude')
  assert.ok(a?.id)
  const rights=['ler','criar','editar','git','commit','teste','build','print']
  let version=''
  async function grant(direitos){
    const state=await control(sala,'salvar',{pasta,id:a.id,direitos,horas:1,versao:version})
    version=state.acessos[0].versao
    for(let i=0;i<30;i++){
      if((await perms()).comandos[direitos[0]])return
      await delay(200)
    }
    assert.fail('O PC não foi conectado')
  }
  await control(sala,'salvar',{pasta,id:a.id,direitos:['editar'],horas:1},400)
  await grant(['criar'])
  assert.deepEqual(Object.keys((await perms()).comandos),['criar'])
  const file='docs/'+(cloudRoom?'cloud':'local')+'.md'
  await cmd('criar',{caminho:file,conteudo:'Primeira ideia\n'})
  await cmd('criar',{caminho:file,conteudo:'não gravar'},true)
  await cmd('ler',{caminho:file},true)
  await cmd('criar',{caminho:'../fora.md',conteudo:'não gravar'},true)
  assert.equal(fs.readFileSync(join(tmp,'fora.md'),'utf8'),'Privado')
  await guest('exec_command',{sessao:b.sessao,comando:'criar',caminho:'outro.md',conteudo:'x'},true)
  await guest('exec_command',{sessao,comando:'listar'},true)
  await who('exec_command',{sessao:outside.sessao,comando:'listar'},true)
  await grant(rights)
  assert.equal((await read()).conteudo.includes('Roda'),true)
  assert.ok((await cmd('listar')).arquivos.some(v=>v.caminho==='index.html'))
  assert.ok((await cmd('buscar',{texto:'ideia'})).achados.some(v=>v.caminho===file))
  for(const path of ['../fora.md','/tmp/abc','C:\\tmp\\x','x:y','x\\z','a/../index.html','.env','.git/config','private.key','roda/secret.json','test.local.json','wrangler.jsonc','mcp_config.json','hard.txt','redirect/fora.md'])await cmd('ler',{caminho:path},true)
  await cmd('shell',{texto:'dir'},true)
  await cmd('criar',{caminho:'redirect/sub/test.txt',conteudo:'recusado'},true)
  assert.ok((await cmd('verificar',{caminho:'test.js'})).valido)
  const old=await read()
  const label=cloudRoom?'cloud':'local'
  const text='Roda '+label
  const change={caminho:'index.html',antes:'Roda',conteudo:text,base:old.base}
  await cmd('editar',change)
  await cmd('editar',change,true)
  assert.ok((await read()).conteudo.includes(text))
  const newFile='docs/revisao-'+label+'.md'
  await cmd('criar',{caminho:newFile,conteudo:'Revisado\n'})
  git('branch','-m','main')
  await cmd('git_commit',{arquivos:[newFile],mensagem:'bloqueado em branch principal'},true)
  git('branch','-m','trabalho')
  const diff=await cmd('git_diff',{caminho:'index.html'})
  assert.ok(diff.diff.includes(text))
  assert.ok((await cmd('git_status')).total>=2)
  await cmd('git_commit',{arquivos:[file],mensagem:'não incluir mudanças anteriores'},true)
  const rev=await cmd('git_commit',{arquivos:['index.html',newFile],mensagem:'teste de '+label})
  assert.equal(rev.commit,git('rev-parse','HEAD'))
  assert.equal(git('show','--format=','--name-only','HEAD').split('\n').length,2)
  assert.ok((await cmd('git_log')).commits.includes('teste de '+label))
  console.log('OK',label,'sala e agente, permissões, caminhos, criação exclusiva, conflito de edição, diff, commit local com dois arquivos')
  // Invalid input must not occupy a job slot, even when Podman isn't installed.
  for(let i=0;i<3;i++){
    const rejected=await cmd('print',{caminho:'inexistente.html'},true)
    assert.match(rejected.erro,/HTML/)
  }
  if(pod){
    for(const op of ['teste','build','print']){
      const {tarefa}=await cmd(op,{perfil:'celular'})
      const idb=(await control(sala)).agentes.find(q=>q.autor==='Antigravity').id
      await guest('exec_command',{sessao:b.sessao,comando:'resultado',tarefa},true)
      assert.notEqual(a.id,idb)
      let result
      for(let i=0;i<118;i++){
        result=await cmd('resultado',{tarefa})
        if(result.estado!=='executando')break
        await delay(1000)
      }
      assert.equal(result.estado,'concluída',op+' '+JSON.stringify(result).slice(0,230))
      if(op==='print'){
        const id=result.arquivo.id
        assert.ok((await panel('sala',{sala})).arquivos.some(a=>a.id===id))
        const img=await who('drive',{sessao,acao:'ler',id,formato:'base64',inicio:0})
        const bytes=Buffer.from(img.conteudo,'base64')
        assert.equal(bytes.readUInt32BE(16),390)
        assert.equal(bytes.readUInt32BE(20),844)
      }else assert.ok(result.saida.includes('Projeto de teste'))
      console.log('OK',label,'Podman',op)
    }
  }
  if(ui){
    browser??=await chromium.launch({headless:true,channel:'chrome'})
    const page=await browser.newPage({viewport:{width:1280,height:900}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(8000)
    await page.goto(url)
    await page.locator('#rooms [data-key="'+sala+'"][data-do=room]').click()
    await page.locator('#roomInfo').getByText('Ponte '+label,{exact:true}).waitFor()
    await page.locator('aside [data-do=pcHome]').click()
    await page.locator('[data-do=pcEdit][data-key="'+a.id+'"]').click()
    await page.locator('.pc-modal input[name=commit]').uncheck()
    await page.locator('.pc-modal input[name=editar]').uncheck()
    await page.locator('.pc-modal [type=submit]').click()
    await page.locator('[data-do=pcRemove][data-key="'+a.id+'"]').waitFor()
    await page.locator('[data-do=pcEdit][data-key="'+a.id+'"]').click()
    assert.equal(await page.locator('.pc-modal input[name=editar]').isChecked(),false)
    if(process.env.RODA_PC_VIEW)await page.screenshot({path:process.env.RODA_PC_VIEW})
    await page.setViewportSize({width:370,height:710})
    assert.ok(await page.locator('.pc-modal').evaluate(m=>m.scrollWidth<=m.clientWidth))
    assert.deepEqual(errors,[])
    await page.close()
    await cmd('editar',change,true)
    version=(await control(sala)).acessos[0].versao
    console.log('OK',label,'permissões no painel local e largura móvel')
  }
  await control(sala,'remover',{id:a.id,versao:version})
  await cmd('listar',{},true)
  version=''
  await grant(['ler'])
  const member=(await panel('sala',{sala})).participantes.find(v=>v.autor==='Claude')
  await panel('chutar',{sala,...member})
  await cmd('listar',{},true)
  if(!cloudRoom){
    const again=await who('entrar',{sala})
    assert.deepEqual((await who('help_command',{sessao:again.sessao})).comandos,{})
  }
  await control(sala,'remover')
  console.log('OK',label,'revogação e expulsão')
}
try{
  fs.mkdirSync(pasta)
  fs.writeFileSync(join(pasta,'index.html'),'<!doctype html><h1>Roda</h1>\n')
  fs.writeFileSync(join(pasta,'test.js'),'console.log("Projeto de teste")\n')
  fs.writeFileSync(join(pasta,'package.json'),JSON.stringify({scripts:{test:'node test.js',build:'node test.js'}}))
  git('init','-b','trabalho')
  git('config','core.autocrlf','false')
  git('add','.')
  git('-c','user.name=Test','-c','user.email=qa@localhost','-c','core.hooksPath='+resolve(tmp,'noop'),'commit','-m','Base de teste')
  fs.writeFileSync(join(tmp,'fora.md'),'Privado')
  fs.writeFileSync(join(pasta,'.env'),'NAO_LER=1')
  for(const file of ['test.local.json','wrangler.jsonc','mcp_config.json'])fs.writeFileSync(join(pasta,file),'{}')
  fs.linkSync(join(tmp,'fora.md'),join(pasta,'hard.txt'))
  fs.symlinkSync(tmp,join(pasta,'redirect'),'junction')
  if(cloud)execFileSync(process.execPath,['scripts/connect.mjs',remote,'test.local.json',home],{windowsHide:true})
  srv=spawn(process.execPath,['--disable-warning=ExperimentalWarning',app,'--servidor',...args],{windowsHide:true,stdio:['ignore','pipe','inherit']})
  await once(srv.stdout,'data')
  await suite(false)
  if(cloud)await suite(true)
}finally{
  if(browser)await browser.close()
  for(const room of webRooms){
    const {token}=await panel('preparar_exclusao',{sala:room.id})
    await panel('excluir_sala',{sala:room.id,token,confirmacao:room.nome})
  }
  for(const client of clients)await client.close()
  if(srv?.exitCode===null){srv.kill();await once(srv,'exit')}
  if(fs.existsSync(join(pasta,'redirect')))fs.unlinkSync(join(pasta,'redirect'))
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})
}
