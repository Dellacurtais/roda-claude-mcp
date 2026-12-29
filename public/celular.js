const el=id=>document.getElementById(id)
const pc=document.querySelector('meta[name="roda-rede"]').content==='pc'
const report=e=>{el('error').textContent=e.message==='Failed to fetch'?'Confira se o Roda está aberto no PC.':e.message;el('error').hidden=false}
async function send(path,data){
  const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','x-roda-celular':'1'},body:JSON.stringify(data)})
  const v=await r.json()
  if(!r.ok)throw Error(v.erro)
  el('error').hidden=true
  return v
}
if(pc){
  el('pc').hidden=false
  let prior='',busy=false
  async function update(op='ver'){
    if(busy)return
    busy=true
    try{
      const v=await send('/controle',{op})
      el('address').textContent=v.address
      el('pin').textContent=v.pin?v.pin.slice(0,4)+' '+v.pin.slice(4):'—'
      el('qr').hidden=!v.qr
      el('gone').hidden=!!v.qr
      el('time').textContent=v.pin?'Válido por '+Math.floor(v.seconds/60)+'min '+String(v.seconds%60).padStart(2,'0')+'s':v.used?'Código utilizado':'Código encerrado'
      if(!v.qr)prior=''
      if(v.qr&&v.pin!==prior){
        prior=v.pin
        const c=el('qr'),s=10
        c.height=c.width=(v.qr.length+8)*s
        const ctx=c.getContext('2d')
        ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height)
        ctx.fillStyle='#161831'
        v.qr.forEach((row,y)=>[...row].forEach((bit,x)=>{if(bit==='1')ctx.fillRect((x+4)*s,(y+4)*s,s,s)}))
      }
      el('devices').hidden=!v.connected
      el('count').textContent=v.connected===1?'1 acesso autorizado':v.connected+' acessos autorizados'
      el('clients').textContent=v.clients.join(', ')
    }catch(e){report(e)}finally{busy=false}
  }
  el('new').onclick=()=>update('gerar')
  el('revoke').onclick=()=>update('revogar')
  update('gerar')
  setInterval(()=>{if(!document.hidden)update()},2000)
  document.onvisibilitychange=()=>{if(!document.hidden)update()}
}else{
  document.querySelector('main').className='phone'
  el('phone').hidden=false
  async function login(data){
    el('login').disabled=true
    try{await send('/parear',data);location.replace('/')}
    catch(e){report(e);el('login').disabled=false}
  }
  document.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    const pin=el('number').value.replace(/\s+/g,'')
    if(!/^\d{8}$/.test(pin))return report(Error('O código deve ter oito números.'))
    login({pin})
  }
  function fromScan(){
    const ticket=location.hash.slice(1)
    if(ticket)history.replaceState(null,'','/')
    if(/^[\w-]{43}$/.test(ticket))login({ticket})
  }
  window.addEventListener('hashchange',fromScan)
  fromScan()
}
