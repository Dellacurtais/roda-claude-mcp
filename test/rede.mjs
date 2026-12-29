import {startLAN,inSubnet} from '../src/rede.mjs'
import {chromium} from 'playwright-core'
import jsQR from 'jsqr'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import fs from 'node:fs'
import net from 'node:net'
import assert from 'node:assert/strict'
const dir=resolve(import.meta.dirname,'..'),home=fs.mkdtempSync(join(tmpdir(),'roda-rede-'))
const ip=process.env.RODA_TEST_IP||'127.0.0.2'
const errors=[]
let desktop,hub,lan,browser,now=Date.now()
const post=(base,path,data,tag='x-roda-celular',origin=base)=>fetch(base+path,{method:'POST',headers:{origin,[tag]:'1','content-type':'application/json'},body:JSON.stringify(data)})
async function run(){
  assert(inSubnet('192.168.0.42','255.255.255.0','192.168.0.120'))
  assert(!inSubnet('192.168.0.42','255.255.255.0','192.168.1.120'))
  const probe=net.createServer().listen(0,'127.0.0.1');await once(probe,'listening')
  const hubPort=probe.address().port
  probe.close()
  desktop='http://127.0.0.1:'+hubPort
  assert.notEqual(hubPort,47321)
  hub=spawn(process.execPath,['--disable-warning=ExperimentalWarning',join(process.env.RODA_BASE||dir,'roda.cjs'),'--servidor','--dados',join(home,'dados'),'--porta',String(hubPort)],{windowsHide:true,stdio:['ignore','pipe','inherit']})
  await once(hub.stdout,'data')
  const local=async(op,data)=>post(desktop,'/api',{op,...data},'x-roda-ui').then(r=>r.json())
  const [room]=await local('painel'),sala=room.id
  const first=await fetch(desktop+'/status').then(r=>r.json())
  lan=startLAN({dir,home,ip,mask:ip.startsWith('127.')?'255.0.0.0':'255.255.255.255',hubPort,port:0,clock:()=>now})
  await once(lan.server,'listening')
  const {address,port}=lan.server.address()
  assert.equal(address,'0.0.0.0')
  const localLink='http://127.0.0.1:'+port,link='http://'+ip+':'+port
  const unauth=await post(link,'/api',{op:'painel'},'x-roda-ui')
  assert.equal(unauth.status,401)
  for(const path of ['/mcp','/controle','/status','/wake.js','/dados/local.key'])assert.equal((await post(link,path,{op:'ver'})).status,404)
  assert.equal((await post(localLink,'/controle',{op:'gerar'},'x-roda-celular',link)).status,403)
  const generate=async()=>post(localLink,'/controle',{op:'gerar'}).then(r=>r.json())
  const old=await generate()
  now+=301000
  assert.equal((await post(link,'/parear',{pin:old.pin})).status,401)
  await generate()
  for(let i=0;i<5;i++)assert.equal((await post(link,'/parear',{pin:'00000000'})).status,401)
  assert.equal((await post(link,'/parear',{pin:'00000000'})).status,429)
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--mute-audio','--no-proxy-server']})
  const pc=await browser.newPage({viewport:{width:880,height:760}})
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const phone=await mobile.newPage()
  for(const p of [pc,phone]){
    p.setDefaultTimeout(7500)
    p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,160))})
  }
  await pc.goto(localLink)
  await pc.waitForFunction(()=>document.getElementById('pin').textContent.length===9)
  await phone.goto(link)
  await phone.waitForSelector('#number')
  if(process.env.SHOTS){
    await pc.screenshot({path:join(process.env.SHOTS,'rede-pc.png')})
    await phone.screenshot({path:join(process.env.SHOTS,'rede-mobile.png')})
  }
  const pic=await pc.evaluate(()=>{
    const c=document.getElementById('qr')
    return {width:c.width,data:Array.from(c.getContext('2d').getImageData(0,0,c.width,c.width).data)}
  })
  const read=jsQR(new Uint8ClampedArray(pic.data),pic.width,pic.width)
  assert(read?.data.startsWith(link+'/#'))
  const pin=(await pc.innerText('#pin')).replace(/\s/g,'')
  await phone.goto(read.data)
  await phone.waitForSelector('#roomInfo h1')
  if(!ip.startsWith('127.'))assert.equal(await phone.evaluate(()=>isSecureContext),false)
  assert.equal((await post(link,'/parear',{pin})).status,401)
  assert.equal(await phone.locator('[data-do="wake"]').count(),0)
  assert.equal(await phone.locator('[data-do="mobileAccess"]').count(),0)
  assert.equal((await mobile.request.post(link+'/mcp',{headers:{origin:link,'x-roda-ui':'1'},data:{op:'painel'}})).status(),404)
  assert.equal((await mobile.request.post(link+'/api',{headers:{origin:desktop,'x-roda-ui':'1'},data:{op:'painel'}})).status(),403)
  await phone.waitForSelector('#status.online',{state:'attached'})
  console.log('OK QR lido, login único, PIN expirado, limite de erros, origem e isolamento de MCP e controle.')
  await local('enviar',{sala,texto:'Olá do PC'})
  await phone.waitForSelector('.msg-text:has-text("Olá do PC")')
  const fc=phone.waitForEvent('filechooser')
  await phone.locator('#composer [data-do="upload"]').click()
  await (await fc).setFiles({name:'celular.txt',mimeType:'text/plain',buffer:Buffer.from('Ensaio da rede')})
  await phone.fill('#message','Resposta móvel')
  await phone.locator('#message').press('Enter')
  await phone.waitForSelector('.msg-text:has-text("Resposta móvel")')
  const hist=await local('ler',{sala})
  assert(hist.mensagens.some(m=>m.texto.includes('Resposta móvel')))
  await phone.click('#tabs [data-key="drive"]')
  await phone.click('.drive-file:has-text("celular.txt")')
  await phone.waitForSelector('#fileStage:has-text("Ensaio da rede")')
  await phone.keyboard.press('Escape')
  const wav=Buffer.alloc(16044)
  wav.write('RIFF');wav.writeUInt32LE(16036,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16)
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28)
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(16000,40)
  const add=await fetch(desktop+'/upload?'+new URLSearchParams({sala,nome:'silencio.wav'}),{method:'POST',headers:{origin:desktop,'x-roda-ui':'1'},body:wav})
  assert(add.ok)
  await phone.click('.drive-file:has-text("silencio.wav")')
  await phone.waitForFunction(()=>document.querySelector('#fileStage audio')?.duration===1)
  await phone.keyboard.press('Escape')
  await phone.click('#tabs [data-key="board"]')
  await phone.waitForSelector('#lanes')
  console.log('OK eventos ao vivo, resposta, anexo com legenda, texto, áudio e Kanban pelo endereço da rede.')
  if(room.permiteExcluir){
    const temporary=await local('criar_sala',{nome:'Sala temporária'})
    await phone.click('header [data-do=menu]')
    await phone.click('#rooms [data-do=deleteRoom][data-key="'+temporary.id+'"]')
    await phone.fill('#roomConfirm','Sala temporária')
    await phone.click('#modal [type=submit]')
    await phone.waitForSelector('#modal',{state:'hidden'})
    assert.deepEqual((await local('painel')).map(r=>r.id),[sala])
    await phone.click('.brand [data-do=menu]')
    console.log('OK exclusão confirmada no celular pareado, outra sala preservada.')
  }
  await pc.waitForSelector('#revoke')
  await pc.click('#revoke')
  await phone.waitForSelector('#number')
  await pc.click('#new')
  await pc.waitForFunction(()=>document.getElementById('pin').textContent.length===9)
  await phone.fill('#number',await pc.innerText('#pin'))
  await phone.click('#login')
  await phone.waitForSelector('#roomInfo h1')
  await phone.click('header [data-do="menu"]')
  await phone.click('[data-do="logoutMobile"]')
  await phone.waitForSelector('#number')
  assert.deepEqual(errors,[])
  assert.deepEqual(await fetch(desktop+'/status').then(r=>r.json()),first)
  console.log('OK revogação, novo acesso por PIN e saída. Instância original preservada.')
}
try{await run()}finally{
  await browser?.close()
  if(lan?.server.listening){lan.server.closeAllConnections();lan.server.close()}
  if(hub&&hub.exitCode===null){hub.kill();await once(hub,'exit')}
  if(home.startsWith(join(tmpdir(),'roda-rede-')))fs.rmSync(home,{recursive:true,force:true,maxRetries:3,retryDelay:200})
}
