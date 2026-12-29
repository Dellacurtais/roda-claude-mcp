export function installMentions({$,state,h,avatar,icon,resize}){
  const input=$('#message'),list=$('#mentions')
  let selected=0,range,options=[]
  const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  input.setAttribute('aria-autocomplete','list')
  input.setAttribute('aria-controls','mentions')
  function hide(){
    range=null
    list.hidden=true
    input.removeAttribute('aria-activedescendant')
  }
  function select(i){
    selected=(i+options.length)%options.length
    input.setAttribute('aria-activedescendant','mention-'+selected)
    Array.from(list.children).forEach((el,j)=>el.setAttribute('aria-selected',String(j===selected)))
    list.children[selected].scrollIntoView({block:'nearest'})
  }
  function show(){
    if(document.activeElement!==input||input.selectionStart!==input.selectionEnd||!state())return hide()
    const pos=input.selectionStart,before=input.value.slice(0,pos)
    const m=before.match(/(?:^|[\s([,{;:!?])@([\p{L}\p{N}_-]*)$/u)
    if(!m)return hide()
    const suffix=input.value.slice(pos).match(/^[\p{L}\p{N}_-]*/u)[0]
    range={start:pos-m[1].length-1,end:pos+suffix.length}
    options=[...(state().pessoas||[]).filter(p=>p.autor!==state().eu?.autor).map(p=>({...p,origem:'Pessoa'})),...state().participantes,{autor:'todos',origem:'Toda a sala'}].filter(p=>fold(p.autor).includes(fold(m[1])))
    if(!options.length)return hide()
    list.innerHTML=options.map((p,i)=>`<button type="button" role="option" tabindex="-1" id="mention-${i}" data-mention="${i}">
      ${p.autor==='todos'?'<span class="avatar me">'+icon('Users',17)+'</span>':avatar(p.autor,p.esperando?'on':'recent')}<b>@${h(p.autor)}</b><small>${h(p.esperando?'Aguardando mensagem':p.origem)}</small></button>`).join('')
    list.hidden=false
    select(0)
  }
  function choose(index){
    if(!range||!options[index])return
    const after=input.value.slice(range.end)
    const val='@'+options[index].autor+(after.startsWith(' ')?'':' ')
    input.setRangeText(val,range.start,range.end,'end')
    if(after.startsWith(' '))input.selectionStart=input.selectionEnd=input.selectionEnd+1
    input.focus()
    input.dispatchEvent(new Event('input',{bubbles:true}))
    hide()
  }
  function open(){
    input.focus()
    const pos=input.selectionStart
    const before=input.value.slice(0,pos)
    if(!before.endsWith('@'))input.setRangeText((/\S$/.test(before)?' ':'')+'@',pos,input.selectionEnd,'end')
    input.dispatchEvent(new Event('input',{bubbles:true}))
  }
  list.addEventListener('mousedown',e=>e.preventDefault())
  list.addEventListener('click',e=>{
    const b=e.target.closest('[data-mention]')
    if(b)choose(Number(b.dataset.mention))
  })
  input.addEventListener('input',e=>{if(!e.isComposing)show()})
  input.addEventListener('compositionend',show)
  input.addEventListener('click',show)
  input.addEventListener('blur',()=>setTimeout(()=>{if(document.activeElement!==input)hide()},140))
  input.addEventListener('keyup',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key))show()})
  input.addEventListener('keydown',e=>{
    if(list.hidden||e.isComposing||e.shiftKey)return
    if(!['Enter','Tab','Escape','ArrowDown','ArrowUp'].includes(e.key))return
    e.preventDefault()
    e.stopImmediatePropagation()
    if(e.key==='Escape')return hide()
    if(e.key==='ArrowDown'||e.key==='ArrowUp')return select(selected+(e.key==='ArrowDown'?1:-1))
    choose(selected)
  })
  return {open,hide}
}
