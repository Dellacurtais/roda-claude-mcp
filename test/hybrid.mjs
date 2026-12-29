import {chromium} from 'playwright-core'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {mkdtempSync,readFileSync,copyFileSync,rmSync,writeFileSync} from 'node:fs'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import net from 'node:net'
import assert from 'node:assert/strict'
const home=mkdtempSync(join(tmpdir(),'roda-hybrid-'))
const remote=process.env.RODA_TEST_URL||'http://127.0.0.1:49771'
const auth=process.env.RODA_TEST_AUTH||'test.local.json'
const {admin}=JSON.parse(readFileSync(auth,'utf8'))
const title='Oficina '+crypto.randomUUID().slice(0,7)
const errors=[],clients=[]
let browser,server,page
const api=async(op,sala,extra={})=>{
  const r=await fetch(remote+'/api',{method:'POST',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({op,sala,...extra})})
  assert.equal(r.status,200,op+' '+r.status)
  return r.json()
}
const save=async(p,key)=>{if(process.env.SHOTS)await p.screenshot({path:join(process.env.SHOTS,key+'.png')})}
try{
  if(process.env.RODA_TEST_PC)copyFileSync(process.env.RODA_TEST_PC,join(home,'cloud.json'))
  else{
    assert.equal(new URL(remote).hostname,'127.0.0.1')
    execFileSync(process.execPath,['scripts/connect.mjs',remote,auth,home])
  }
  const listener=net.createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  const port=listener.address().port
  listener.close()
  const url='http://127.0.0.1:'+port
  const args=['--disable-warning=ExperimentalWarning',resolve('roda.cjs'),'--dados',home,'--porta',String(port)]
  server=spawn(process.execPath,[...args,'--servidor'],{windowsHide:true,stdio:['ignore','pipe','inherit']})
  await once(server.stdout,'data')
  browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--no-first-run']})
  const newPage=async(width=1330)=>{
    const p=await browser.newPage({viewport:{width,height:860}})
    p.setDefaultTimeout(15000)
    p.on('pageerror',e=>{console.error(e.message.slice(0,130));errors.push(e.message)})
    p.on('console',e=>{if(e.type()==='error')console.warn(e.text().slice(0,180))})
    return p
  }
  page=await newPage()
  await page.goto(url)
  await page.locator('#roomInfo h1').waitFor()
  const local=await page.locator('#roomInfo code').innerText()
  await page.locator('.new-room').click()
  await page.locator('select[name=destino]').selectOption('nuvem')
  await page.locator('[name=nome]').fill(title)
  await save(page,'escolha')
  await page.locator('#modal [type=submit]').click()
  await page.getByRole('heading',{name:title,exact:true}).waitFor()
  const id=await page.locator('#roomInfo code').innerText()
  assert.match(id,/^CF-/)
  console.log('OK seletor de sala e destino online')
  const online=await newPage(393)
  await online.goto(remote)
  await online.locator('#login').waitFor()
  await save(online,'entrada')
  await online.locator('input[name=senha]').fill(admin)
  await online.locator('#login button').click()
  await online.locator('#roomInfo h1').waitFor()
  if(await online.locator('#roomInfo h1').innerText()!==title){
    await online.locator('header [data-do=menu]').click()
    await online.locator('[data-do=room][data-key="'+id+'"]').click()
  }
  await online.getByRole('heading',{name:title,exact:true}).waitFor()
  assert.equal(await online.locator('[data-do=room][data-key="'+local+'"]').count(),0)
  await online.locator('#status.online').waitFor()
  async function client(name){
    const c=new Client({name,version:'2'})
    clients.push(c)
    await c.connect(new StdioClientTransport({command:process.execPath,args:[...args,'--mcp','--cliente',name]}))
    return async(name,input)=>{
      const r=await c.callTool({name,arguments:input})
      if(r.isError)throw Error(name+' '+r.content[0].text.slice(0,100))
      return JSON.parse(r.content[0].text)
    }
  }
  for(const name of ['Claude','Antigravity','ChatGPT']){
    const run=await client(name)
    const here=await run('entrar',{sala:local})
    await run('enviar',{sessao:here.sessao,texto:'Somente neste PC'})
    assert.ok((await run('buscar_contexto',{sessao:here.sessao,consulta:'neste PC'})).resultados.length)
    const {sessao}=await run('entrar',{sala:id})
    if(name==='Claude'){
      const {pasta}=await run('drive',{sessao,acao:'pasta'})
      writeFileSync(join(pasta,'teste.md'),'Arquivo em troca')
      const file=await run('drive',{sessao,acao:'importar',nome:'teste.md'})
      const copy=await run('drive',{sessao,acao:'baixar',id:file.id})
      assert.equal(readFileSync(copy.copia,'utf8'),'Arquivo em troca')
    }
    await run('enviar',{sessao,texto:'**'+name+'** na sala online'})
    const results=await run('acompanhar',{sessao})
    assert.ok(!results.mensagens.some(m=>m.texto.includes('neste PC')))
    assert.ok(!(await run('acompanhar',{sessao:here.sessao})).mensagens.some(m=>m.texto.includes('online')))
  }
  await online.locator('#timeline').getByText('ChatGPT',{exact:true}).first().waitFor()
  await page.locator('#timeline').getByText('ChatGPT',{exact:true}).first().waitFor()
  console.log('OK login, WebSocket, 3 clientes stdio nas duas modalidades, salas isoladas')
  await page.locator('#tabs [data-key=board]').click()
  await page.locator('.board-buttons [data-do=taskAdd]').click()
  await page.locator('#modal [name=name]').fill('Validar busca com referências')
  await page.locator('#modal [type=submit]').click()
  await page.locator('.task-body').first().click()
  await page.locator('#taskNote').fill('Fonte conferida.')
  await page.locator('#taskPercent').fill('70')
  await page.locator('[data-do=taskPost]').click()
  await page.locator('#taskTimeline').getByText('Fonte conferida.').waitFor()
  await page.locator('#modal [data-do=close]').first().click()
  await online.locator('#tabs [data-key=board]').click()
  await online.locator('.task-body').getByText('Validar busca com referências').waitFor()
  await save(online,'celular')
  await save(page,'hibrido')
  await page.locator('[data-do=invite]').last().click()
  await page.locator('[data-do=accessKeys]').click()
  await page.locator('#modal [name=nome]').fill('Revisor')
  await page.locator('#modal [type=submit]').click()
  await page.locator('#agentKey').waitFor()
  assert.ok((await page.locator('#agentKey').inputValue()).startsWith('Bearer roda_'))
  assert.equal(errors.length,0)
  console.log('OK Kanban no desktop e celular, comentário, progresso e convite restrito')
}catch(e){
  if(page){
    console.log('Painel',await page.locator('#formError,#toast').allTextContents().catch(()=>[]))
  }
  throw e
}finally{
  await browser?.close()
  await Promise.allSettled(clients.map(c=>c.close()))
  if(server?.exitCode===null){server.kill();await once(server,'exit')}
  const rows=await api('painel')
  for(const r of rows.filter(r=>r.nome===title)){
    const info=await api('preparar_exclusao',r.id)
    assert.equal(info.nome,title)
    await api('excluir_sala',r.id,{token:info.token,confirmacao:title})
  }
  if(home.startsWith(join(tmpdir(),'roda-hybrid-')))rmSync(home,{recursive:true,force:true})
}
