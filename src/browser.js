// The live server already exposes /app.js. The PDF worker uses the same asset,
// with its own global scope and no extra HTTP endpoint or external code.
if (typeof ServiceWorkerGlobalScope !== 'undefined' && globalThis instanceof ServiceWorkerGlobalScope) {
  require('./media-worker.js')
} else if (typeof document === 'undefined') {
  require('pdfjs-dist/build/pdf.worker.mjs')
} else {
  if(document.querySelector('#login')){
    const form=document.querySelector('#login'),err=document.querySelector('#loginError')
    form.onsubmit=async e=>{
      e.preventDefault()
      form.querySelector('button').disabled=true
      try{
        const res=await fetch('/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({senha:form.senha.value})})
        if(!res.ok)throw Error((await res.json()).erro)
        form.reset();location.replace('/')
      }catch(e){err.hidden=false;err.textContent=e.message}
      finally{form.querySelector('button').disabled=false}
    }
  }else require('./ui.js')
}
