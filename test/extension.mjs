// Real Chromium extension and isolated Worker. Only provider pages are fixtures.
// No personal profile, real approval or message to any provider is involved.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {build} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {chromium} from 'playwright-core'
import {buildExtension} from '../scripts/build-extension.mjs'
import {conversation,promptFor,urls,joinPrompt,blankChat} from '../extension/common.js'
import {testAgent} from './web-invites.mjs'
import {rate} from '../server/web-wake.js'

const sala='CF-ABCDE-FGHIJ'
for(const url of ['https://chatgpt.com','https://claude.ai/new','https://gemini.google.com/app',
  'https://gemini.google.com.evil.test/app/aaaaaaab','https://chatgpt.com/share/12345678','https://claude.ai@evil.test/chat/abcd1234'])
  assert.equal(conversation(url),null)
assert.equal(conversation('https://gemini.google.com/u/2/app/abcdef1234').app,'gemini')
assert.equal(conversation('https://chatgpt.com/g/g-test/c/abcdef1234').app,'chatgpt')
assert.throws(()=>promptFor(sala+' text',1))
assert.throws(()=>promptFor(sala,0))
assert.deepEqual(rate([0],180000),{recent:[0]})
assert.equal(rate([0,200000],205000).estado,'intervalo')
assert.equal(rate([0,200000,400000,600000],3550000).estado,'limite')
assert.deepEqual(rate([0],3600000),{recent:[]})
console.log('OK origens, formatos de conversa, aviso fixo, intervalo e limite por hora')

const legacy=process.argv.includes('--legacy')
const invites=process.argv.includes('--convites')
const users=[
  ['Gemini','gemini-por-id','https://gemini.google.com/app/bca1234acabdefaa',
    legacy?'<div class="input-area"><rich-textarea><div contenteditable="true" class="ql-editor"><p><br></p></div></rich-textarea><button class="send-button" aria-label="Enviar mensagem">↑</button></div>':
    `<section data-test-id="confirmation-action-card"><button disabled aria-disabled="true" aria-label="Permitir uma vez">Permitir uma vez</button><button disabled aria-disabled="true" aria-label="Sempre permitir">Sempre permitir</button></section>
     <button aria-label="Enviar mensagem" onclick="sent.push('fora do formulário')">Outro envio</button>
     <form><div><div><div><div><div data-test-id="prompt-input" data-lexical-editor="true" aria-label="Peça ao Gemini" role="textbox" contenteditable="true"><p><br></p></div></div></div></div></div>
     <button type="button" aria-label="Ditar" onclick="sent.push('microfone')">Mic</button>
     <button type="submit" data-test-id="send-button" aria-label="Enviar mensagem" hidden>↑</button></form>`],
  ['ChatGPT','web-por-id','https://chatgpt.com/c/35b928fb-9201-4a2e-aa40-d45893d97736',
    '<form><div contenteditable="true" id="prompt-textarea" class="ProseMirror"><p><br></p></div><button type="button" data-testid="send-button" aria-label="Send prompt">↑</button></form>'],
  ['Claude','claude-por-id','https://claude.ai/chat/c5b928fb-9201-4a2e-aa40-d45893d97736',
    '<fieldset><div contenteditable="true" data-testid="chat-input" class="ProseMirror"><p><br></p></div><button aria-label="Send message">↑</button></fieldset>']
]
const token=()=>randomBytes(32).toString('hex'),digest=v=>createHash('sha256').update(v).digest('hex')
const sid=token(),admin=token()
const {outputFiles}=await build({entryPoints:['server/worker.js'],format:'esm',platform:'node',target:'es2022',bundle:true,write:false,external:['cloudflare:*']})
const mf=new Miniflare(convertV4MiniflareOptions({
  host:'127.0.0.1',port:0,modules:true,script:outputFiles[0].text,compatibilityDate:'2026-12-25',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],
  d1Databases:['DB'],r2Buckets:['DRIVE'],kvNamespaces:['OAUTH_KV'],durableObjects:{ROOM:{className:'Sala',useSQLite:true}},
  bindings:{ADMIN_HASH:digest(admin)}
}))
let ctx,origin
const api=async(op,args={})=>{
  const res=await mf.dispatchFetch(origin+'/api',{method:'POST',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({op,sala,...args})})
  assert.equal(res.status,200,op)
  return res.json()
}
const post=texto=>api('enviar',{texto})
const eventually=async(fn,desc,limit=10000)=>{
  const until=Date.now()+limit
  while(Date.now()<until){
    if(await fn())return
    await delay(150)
  }
  throw Error('Tempo esgotado · '+desc)
}
try{
  origin=(await mf.ready).origin
  const tmp=await buildExtension(origin,resolve('build',invites?'test-invite':'test-extension'))
  const manifest=JSON.parse(readFileSync(tmp+'/manifest.json'))
  assert.deepEqual(manifest.host_permissions,['http://127.0.0.1/*'])
  assert.deepEqual(manifest.optional_host_permissions,Object.values(urls).map(u=>new URL(u).origin+'/*'))
  if(invites){
    // Model Chrome's one-time optional site grants in this fixture only.
    manifest.host_permissions.push(...manifest.optional_host_permissions)
    delete manifest.optional_host_permissions
    writeFileSync(tmp+'/manifest.json',JSON.stringify(manifest))
  }
  const db=await mf.getD1Database('DB')
  const sql=(q,...args)=>db.prepare(q).bind(...args).run()
  for(const file of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort()){
    const source=readFileSync('migrations/'+file,'utf8').replace(/^--.*$/gm,'').replace(/;\s*END;/g,'__END__')
    for(const stmt of source.split(';').map(x=>x.trim()).filter(Boolean))await db.prepare(stmt.replace('__END__','; END;')).run()
  }
  await sql("UPDATE pessoas SET login='Aurora' WHERE id='principal'")
  await sql("INSERT INTO logins(hash,expira) VALUES (?,?)",digest(sid),Date.now()+3600000)
  await sql("INSERT INTO salas(id,nome,descricao,criada) VALUES (?,'Produto','',?)",sala,Date.now())
  for(const [who,access] of users){
    const name=who+'-Web'
    await sql('INSERT INTO acessos(chave,id,nome,data) VALUES(?,?,?,?)',token(),access,name,Date.now())
    await sql('INSERT INTO agentes(sala,acesso,participante,autor,apelido,ativo,sessao) VALUES(?,?,?,?,?,?,?)',sala,access,token(),name,name.toLowerCase(),Date.now(),sala+'.'+token())
  }
  await post('@Gemini-Web @ChatGPT-Web @Claude-Web antes de ativar')
  ctx=await chromium.launchPersistentContext('',{
    headless:true,channel:'chromium',executablePath:process.env.RODA_CHROMIUM||chromium.executablePath(),
    args:['--disable-extensions-except='+tmp,'--load-extension='+tmp,'--disable-background-networking','--enable-unsafe-extension-debugging']
  })
  const browser=await ctx.browser().newBrowserCDPSession()
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:8000})
  const id=new URL(worker.url()).hostname
  const state=()=>worker.evaluate(async()=> (await chrome.storage.session.get('links')).links||[])
  ctx.setDefaultTimeout(5000)
  const external=[]
  await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url())
    if(u.origin===origin){
      const file=u.pathname==='/'?'index.html':u.pathname.slice(1)
      if(['index.html','app.js','style.css','mark.svg','ilustra.svg','inter.woff2','jakarta.woff2'].includes(file))
        return route.fulfill({path:resolve('dist',file)})
      return route.continue()
    }
    const fresh=blankChat(u.href)
    const fake=users.find(v=>v[2]===u.href||invites&&v[0].toLowerCase()===fresh?.app)
    if(fake)return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><body>'+fake[3]+`
      <script>
      window.sent=[]
      const editor=document.querySelector('[contenteditable]'),button=document.querySelector('[data-test-id="send-button"]')||document.querySelector('button')
      const mic=document.querySelector('[aria-label="Ditar"]')
      button.disabled=true
      editor.oninput=()=>{
        if(mic){
          if(!editor.querySelector('p'))return
          mic.hidden=!!editor.textContent
          button.hidden=!mic.hidden
        }
        button.disabled=!editor.textContent
      }
      button.onclick=e=>{
        e.preventDefault();sent.push(editor.textContent);editor.textContent='';button.disabled=true
        if(${!!fresh})history.pushState({},'',${JSON.stringify(fake[2])})
      }
      </script>`})
    if(u.protocol==='chrome-extension:')return route.continue()
    external.push(u.hostname)
    return route.abort()
  })
  const panel=ctx.pages()[0]
  // The static HTML is fulfilled by Playwright, which treats it as a
  // public response. Allow the fixture to talk to its own loopback Worker.
  await ctx.grantPermissions(['local-network-access'],{origin})
  panel.on('pageerror',e=>console.error(e.message))
  panel.on('response',r=>{if(r.status()>=400)console.error(new URL(r.url()).pathname,r.status())})
  await ctx.addCookies([{name:'roda_sid',value:sid,url:origin,httpOnly:true,sameSite:'Strict'}])
  await panel.goto(origin)
  await panel.waitForSelector('#status.online',{state:'attached'})
  await panel.waitForSelector('[data-do=room]')
  if(invites){
    await panel.locator('header [data-do=invite]').click()
    await panel.waitForSelector('#webStatus')
    await panel.evaluate(()=>document.querySelector('[data-do=webChat]').click())
    assert.equal(ctx.pages().length,1)
    for(const [name,,path] of users){
      const app=name.toLowerCase(),mcp=await testAgent(origin,sid,app)
      const button=panel.locator('[data-do=webChat][data-key="'+app+'"]')
      const waiting=ctx.waitForEvent('page',{timeout:9000})
      await button.click()
      const created=await waiting
      await eventually(async()=>created.url()===path,'nova aba '+name+' · '+await panel.locator('#webStatus').innerText())
      const [text]=await created.evaluate(()=>window.sent)
      const convite=text.match(/"convite":"([a-f0-9]{24})"/)[1]
      assert.equal(text,joinPrompt(sala,convite))
      assert.equal((await state()).length,0)
      await mcp('entrar',{sala,convite})
      await eventually(async()=>(await state()).some(b=>b.app===app&&b.sala===sala&&b.path===path),'vínculo confirmado '+name)
      await panel.bringToFront()
      await button.click()
      await delay(400)
      assert.equal(ctx.pages().length,2)
      assert.equal((await created.evaluate(()=>window.sent)).length,1)
      await created.close()
      await eventually(async()=>!(await state()).length,'fechamento')
    }
    console.log('OK · convite com clique real, nova aba, confirmação MCP OAuth e bloqueio de duplicação nos três sites simulados')
    assert.deepEqual(external,[])
    await panel.locator('#modal [data-do=close]').first().click()
  }
  if(!invites){
  await panel.locator('[data-do=chatgptWeb]').click()
  await panel.locator('#modal').getByText(/Use @todos no chat/).waitFor({timeout:5000})
  await panel.getByRole('button',{name:'Ativar repasses',exact:true}).click({timeout:5000})
  await panel.getByRole('button',{name:'Desativar repasses',exact:true}).waitFor({timeout:5000})
  assert.ok((await api('repasses_web')).ativo)
  await panel.locator('#modal [data-do=close]').first().click()
  const popup=await ctx.newPage(),pages=[]
  await popup.setViewportSize({width:380,height:800})
  const open=async page=>{
    await page.bringToFront()
    const target=(await browser.send('Target.getTargets',{filter:[{type:'tab'}]})).targetInfos.find(t=>t.url===page.url())
    assert.ok(target)
    // Activate the toolbar action in this isolated browser, granting activeTab
    // with the original manifest. Render the same popup in a test view.
    await browser.send('Extensions.triggerAction',{id,targetId:target.targetId})
    await popup.goto('chrome-extension://'+id+'/popup.html')
    await popup.waitForSelector('#setup')
  }
  const sent=p=>p.evaluate(()=>window.sent)
  for(const [who,,url] of users){
    const p=await ctx.newPage()
    await p.goto(url)
    pages.push(p)
    await open(p)
    assert.equal(await popup.locator('#room').inputValue(),sala,await popup.locator('body').innerText())
    if(pages.length===1&&process.env.RODA_SHOTS)await popup.locator('body').screenshot({path:resolve(process.env.RODA_SHOTS,'vincular.png')})
    await popup.click('.primary')
    await eventually(async()=>Number(await popup.locator('#count').textContent())===pages.length,'vincular '+who)
    console.log('OK vínculo da aba '+who)
  }
  await popup.mouse.move(1,1)
  if(process.env.RODA_SHOTS)await popup.locator('body').screenshot({path:resolve(process.env.RODA_SHOTS,'conversas.png')})
  const [gemini,chatgpt,claude]=pages
  assert.equal((await state())[0].state,'ready')
  await chatgpt.evaluate(()=>{editor.textContent='Meu rascunho'})
  await claude.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<button data-testid="stop-button">Stop</button>'))
  const {chave}=await api('credencial',{nome:'Codex'})
  async function mcp(name,args){
    const r=await mf.dispatchFetch(origin+'/mcp',{method:'POST',headers:{authorization:'Bearer '+chave,accept:'application/json, text/event-stream','content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
    const data=await r.json()
    assert.ok(data.result&&!data.result.isError,name)
    return JSON.parse(data.result.content[0].text)
  }
  const {sessao}=await mcp('entrar',{sala,nome:'Codex'})
  await mcp('enviar',{sessao,texto:'O @Gemini-Web citou esta fonte.'})
  const first=await mcp('enviar',{sessao,chamar:'Gemini-Web',texto:'Confira o dado que nunca vai para o editor'})
  const card=await api('kanban',{acao:'criar',atividade:'Revisar',responsavel:'Claude-Web',base:0})
  const human=await post('@todos aviso humano: dado que nunca vai para o editor')
  await eventually(async()=>(await sent(gemini)).length===1,'Gemini livre',13000)
  assert.deepEqual(await sent(gemini),[promptFor(sala,first.id)])
  console.log('OK envio único no Gemini',legacy?'Quill':'prompt-input com microfone e outro envio fora do formulário')
  assert.deepEqual(await sent(chatgpt),[])
  assert.equal(await chatgpt.evaluate(()=>editor.textContent),'Meu rascunho')
  assert.deepEqual(await sent(claude),[])
  await claude.evaluate(()=>document.querySelector('[data-testid=stop-button]').remove())
  await chatgpt.evaluate(()=>{editor.textContent='';document.body.insertAdjacentHTML('beforeend','<div role="dialog"><button>Aprovar</button></div>')})
  await post('Sem menção. Nova atualização do painel.')
  await eventually(async()=>(await sent(claude)).length===1,'Claude após a geração')
  const events=await api('ler')
  assert.deepEqual(await sent(claude),[promptFor(sala,events.mensagens.find(m=>m.ref===card.id).id)])
  assert.deepEqual(await sent(chatgpt),[])
  await chatgpt.evaluate(()=>document.querySelector('[role=dialog]').remove())
  await chatgpt.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<button aria-label="Permitir uma vez" onclick="sent.push(1)">Permitir uma vez</button>'))
  await post('Pedido de aprovação pendente')
  await eventually(async()=>(await state())[1]?.state==='approval','pedido ativo')
  assert.deepEqual(await sent(chatgpt),[])
  await chatgpt.evaluate(()=>document.querySelector('[aria-label="Permitir uma vez"]').remove())
  await post('Pode verificar a fila')
  await eventually(async()=>(await sent(chatgpt)).length===1,'ChatGPT sem rascunho')
  assert.deepEqual(await sent(chatgpt),[promptFor(sala,human.id)])
  console.log('OK @todos via WebSocket, agrupamento, editores, rascunho, geração, aprovação e Kanban')
  await open(gemini)
  await popup.locator('.item').first().getByText('Pausar').click()
  await popup.getByRole('button',{name:'Retomar'}).waitFor()
  await post('@Gemini-Web pausado')
  await popup.getByRole('button',{name:'Retomar'}).click()
  await eventually(async()=>(await state())[0]?.paused===false,'retomada')
  assert.equal((await state())[0].cursor,(await api('ler')).cursor)
  await popup.locator('.item').last().getByText('Desvincular').click()
  await eventually(async()=>(await state()).length===2,'desvincular')
  await chatgpt.evaluate(()=>history.pushState({},'', '/c/otherconversation'))
  await eventually(async()=>(await state()).length===1,'navegação')
  await post('@Gemini-Web @ChatGPT-Web @Claude-Web não deve repetir')
  await eventually(async()=>(await state())[0].state==='intervalo','limite')
  for(const p of pages)assert.equal((await sent(p)).length,1)
  await gemini.close()
  await eventually(async()=>(await state()).length===0,'aba fechada')
  assert.deepEqual(external,[])
  console.log('OK pausa, retomada sem histórico, remoção, troca de chat, limite, aba fechada e zero pedidos externos')
  }
}finally{
  await ctx?.close()
  await mf.dispose()
}
