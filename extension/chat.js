import {conversation,promptFor,blankChat,joinPrompt} from './common.js'

// Injected on a manual binding or in the specific tab a user just requested.
// It receives no message bodies, names from chat, credentials or executable text.
const controls={
  gemini:{
    input:'form [data-test-id="prompt-input"][role="textbox"][contenteditable=true], rich-textarea .ql-editor[contenteditable=true], .input-area .ql-editor[contenteditable=true], [data-test-id="chat-input"][contenteditable=true]',
    send:'button.send-button, button[data-test-id="send-button"]',
    busy:'button.stop-button, button[data-test-id="stop-button"], .response-container.streaming',
    scope:'input-area-v2,input-area,.input-area-container,.input-area'
  },
  chatgpt:{
    input:'#prompt-textarea[contenteditable=true], textarea#prompt-textarea',
    send:'button[data-testid="send-button"],button#composer-submit-button[data-testid="send-button"]',
    busy:'button[data-testid="stop-button"],button[data-testid="stop-generating-button"],[data-message-author-role="assistant"] .result-streaming',
    scope:'form,[data-type="unified-composer"],[data-testid="composer"]'
  },
  claude:{
    input:'[data-testid="chat-input"][contenteditable=true], [data-testid="chat-input"] .ProseMirror[contenteditable=true], div.ProseMirror[contenteditable=true]',
    send:'button[data-testid="send-button"],button[data-testid="send-message"]',
    busy:'button[data-testid="stop-button"],[data-is-streaming="true"]',
    scope:'form,fieldset,[data-testid="chat-input-container"],[data-testid="composer"]'
  }
}
const visible=e=>!!e?.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible'&&
  !e.closest('[hidden],[inert],[aria-hidden="true"]')
const all=(selector,root=document)=>[...root.querySelectorAll(selector)].filter(visible)
const text=el=>el instanceof HTMLTextAreaElement?el.value:el.textContent
const label=el=>(el.getAttribute('aria-label')||el.getAttribute('title')||'').trim()
const sendLabel=/^(send( message| prompt)?|enviar( mensagem| comando| prompt)?)$/i
const stopLabel=/^(stop|cancel response|parar|interromper|cancelar resposta)(\s|$)/i
const approvalLabel=/^(allow|approve|confirm|always allow|autorizar|permitir|aprovar|confirmar|sempre permitir)( |$)/i
const approvalCard='[data-test-id="confirmation-action-card"]'
const unsafe='[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true],[data-testid="approval-request"],[data-testid="tool-approval"],[data-testid="confirmation-dialog"]'
const files='[data-testid*="attachment"],[data-testid*="file-pill"],[data-testid*="file-upload-preview"],file-preview,upload-preview,[data-testid*="reply-preview"],[data-testid="quote-preview"],[aria-label^="Remove file"],[aria-label^="Remover arquivo"],[aria-label^="Remove attachment"],[aria-label^="Remover anexo"],[aria-label^="Remove image"],[aria-label^="Remover imagem"]'
function inspect(path,expected='',joining=false){
  const c=joining?blankChat(location.href):conversation(location.href)
  if(!c||c.path!==path||window.top!==window)return {state:'changed'}
  if(joining&&all('[data-message-author-role],user-query,model-response,[data-testid="user-message"],[data-testid="assistant-message"]').length)return {state:'changed'}
  const rule=controls[c.app]
  if(all(unsafe+','+rule.busy).length||all('button[aria-label]').some(b=>stopLabel.test(label(b))))return {state:'busy'}
  const inputs=all(rule.input)
  if(inputs.length!==1)return {state:'missing'}
  const input=inputs[0]
  if(input.matches(':disabled,[readonly],[aria-disabled=true]')||input.closest('[aria-busy=true]'))return {state:'busy'}
  const form=input.closest('form')
  const scope=form||input.closest(rule.scope)||input.parentElement?.parentElement||input
  // Gemini keeps disabled consent buttons in the history of earlier turns.
  // An actionable confirmation anywhere on the page still blocks delivery.
  if(all('button:enabled:not([aria-disabled=true])').some(b=>b.closest(approvalCard)||
    approvalLabel.test(label(b)||b.textContent.trim())))return {state:'approval'}
  if(input.querySelector('img,a,button,video,audio,[contenteditable=false]')||
    all(files,scope).length||[...document.querySelectorAll('input[type=file]')].some(el=>el.files?.length))return {state:'draft'}
  if(expected&&!text(input))return {state:'waiting'}
  if(text(input)!==expected)return {state:'draft'}
  if(!expected)return {state:'ready',input}
  const sends=all('button',form||document).filter(b=>(!form||b.form===form)&&(b.matches(rule.send)||sendLabel.test(label(b))))
  // A recognized send control must be unique, belong to this composer and
  // never turn into a stop/approval/microphone button during the hand-off.
  const send=sends[0]
  if(sends.length!==1||send.disabled||send.matches('[aria-disabled=true]')||
    (label(send)&&!sendLabel.test(label(send)))||send.closest(unsafe+','+approvalCard)||
    (!scope.contains(send)&&!input.parentElement?.parentElement?.parentElement?.parentElement?.contains(send)))return {state:'waiting'}
  return {state:'ready',input,send}
}
function change(input,value){
  if(input instanceof HTMLTextAreaElement){
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,value)
    input.dispatchEvent(new InputEvent('input',{bubbles:true,data:value,inputType:'insertText'}))
  }else{
    const range=document.createRange()
    // Lexical keeps the caret in its empty paragraph. Replacing that node
    // directly can leave the visible text out of sync with the editor.
    const paragraph=value&&input.matches('[data-lexical-editor="true"]')&&input.querySelector(':scope > p:only-child')
    range.selectNodeContents(paragraph||input)
    if(paragraph)range.collapse(true)
    const selection=getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    document.execCommand(value?'insertText':'delete',false,value)
  }
}
function attach(){
  if(globalThis.rodaWakeListener)return
  globalThis.rodaWakeListener=true
  let busy=false,lastHuman=0,interactions=0
  const spent=new Set()
  for(const kind of ['keydown','paste','pointerdown','drop','compositionstart'])document.addEventListener(kind,event=>{
    if(event.isTrusted){lastHuman=Date.now();interactions++}
  },true)
  async function deliver(m){
    if(busy||Date.now()-lastHuman<8000)return 'busy'
    const joining=m.type==='join'||m.type==='blank'
    const probe=inspect(m.path,'',joining)
    if(m.type==='probe'||m.type==='blank'||probe.state!=='ready')return probe.state
    const message=joining?joinPrompt(m.sala,m.convite):promptFor(m.sala,m.evento)
    const key=joining?'convite':m.sala+':'+m.evento
    if(spent.has(key)||!Number.isSafeInteger(m.until)||Date.now()>m.until)return 'expired'
    spent.add(key)
    busy=true
    const before=interactions,input=probe.input,focus=document.activeElement
    let clicked=false
    try{
      input.focus({preventScroll:true})
      if(interactions!==before||inspect(m.path,'',joining).input!==input)return 'draft'
      change(input,message)
      // Background tabs can throttle timers. Never click a delayed stale button.
      for(let i=0;i<30;i++){
        await new Promise(resolve=>setTimeout(resolve,100))
        if(interactions!==before||Date.now()>m.until)return 'expired'
        const now=inspect(m.path,message,joining)
        if(now.state==='waiting')continue
        if(now.input!==input||!now.send)return now.state
        clicked=true
        now.send.click()
        await new Promise(resolve=>setTimeout(resolve,300))
        return !input.isConnected||!text(input)?'clicked':'uncertain'
      }
      return text(input)===message?'buttonMissing':'insertFailed'
    }finally{
      if(!clicked&&before===interactions&&input.isConnected&&text(input)===message&&(joining?blankChat(location.href):conversation(location.href))?.path===m.path){
        change(input,'')
      }
      if(before===interactions&&document.activeElement===input&&focus!==input&&focus?.isConnected)focus.focus({preventScroll:true})
      busy=false
    }
  }
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||!['probe','deliver','blank','join'].includes(message.type))return
    deliver(message).then(state=>reply({state})).catch(()=>reply({state:'uncertain'}))
    return true
  })
}
attach()
