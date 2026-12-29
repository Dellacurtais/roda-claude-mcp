// Use the actual compiled panel with a local Worker and a simulated OAuth provider.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
export async function testInviteUI(origin,owner,call){
  const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--no-first-run']})
  try{
    const page=await browser.newPage({viewport:{width:1200,height:820}})
    page.setDefaultTimeout(9000)
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.context().addCookies([{name:'roda_sid',value:owner.split('=')[1],url:origin,secure:true,httpOnly:true,sameSite:'Strict'}])
    await page.routeWebSocket('**/eventos',()=>{})
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname
      if(url.origin!==origin)return route.abort()
      if(path==='/')return route.fulfill({path:'dist/index.html'})
      if(/^\/[\w.-]+\.(js|woff2|svg|css)$/.test(path))return route.fulfill({path:'dist'+path})
      if(path!=='/api'&&path!=='/sessao'&&!path.startsWith('/auth/github'))return route.abort()
      const headers=await req.allHeaders()
      const r=await call(path+url.search,{method:req.method(),headers:{cookie:headers.cookie||'',origin,'content-type':'application/json','x-roda-ui':'1'},body:req.postData()||undefined})
      const cookies=r.headers.getSetCookie()
      if(cookies.length)await page.context().addCookies(cookies.map(line=>{
        const pair=line.split(';')[0],eq=pair.indexOf('=')
        return {url:origin,name:pair.slice(0,eq),value:pair.slice(eq+1),secure:true,httpOnly:true}
      }))
      if(path==='/auth/github'&&r.status===303){
        const state=new URL(r.headers.get('location')).searchParams.get('state')
        assert.match(state,/^[a-f0-9]{48}$/)
        return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url=/auth/github/voltar?code=test-code-HostTeste&amp;state='+state+'">'})
      }
      await route.fulfill({status:r.status,contentType:r.headers.get('Content-Type')||'text/plain',body:await r.text()})
    })
    await page.goto(origin)
    await page.locator('[data-do=manageTeam]').click()
    await page.locator('#inviteLogin').fill('@Bia')
    await page.locator('[data-do=checkPerson]').click()
    await page.locator('#inviteFallback').waitFor()
    await page.locator('[data-do=lookupGithub]').click()
    const match=page.locator('#inviteMatch a')
    await match.waitFor()
    assert.equal(await match.getAttribute('href'),'https://github.com/Bia')
    assert.equal(await page.locator('#inviteLogin').inputValue(),'Bia')
    for(const width of [375,1280]){
      await page.setViewportSize({width,height:800})
      assert.ok(await page.locator('dialog[open]').evaluate(el=>el.scrollWidth<=el.clientWidth))
    }
    if(process.env.RODA_TEAM_SHOT)await page.screenshot({path:process.env.RODA_TEAM_SHOT})
    await page.locator('#inviteLogin').fill('Caio')
    assert.ok(!await match.isVisible())
    assert.deepEqual(errors,[])
    console.log('OK botão Conferir, retorno autenticado ao formulário sem convite, edição e largura móvel')
  }finally{await browser.close()}
}
