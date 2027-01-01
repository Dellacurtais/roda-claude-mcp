import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {empty,encode,title,parse,attachments,prerequisite,nextNumber} from '../src/cards.js'

export async function testCleanup({api,db,mf,page,url}){
  const bucket=await mf.getR2Bucket('DRIVE')
  const local=async(op,args={},code=200)=>{
    const r=await fetch(url+'/api',{method:'POST',headers:{origin:url,'x-roda-ui':'1'},body:JSON.stringify({op,...args})})
    const out=await r.json()
    assert.equal(r.status,code,op+' '+out.erro)
    return out
  }
  for(const run of [api,local]){
    const online=run===api
    const {id:sala}=await run('criar_sala',{nome:'Limpeza'})
    const req=(op,p={},code)=>run(op,{sala,...p},code)
    const prepare=(tipo,ids,code)=>req('preparar_limpeza',{tipo,ids},code)
    const remove=({tipo,ids,token},code)=>req('excluir_itens',{tipo,ids,token,confirmacao:true},code)
    const doc=await req('documentos',{acao:'criar',tipo:'Spec',titulo:'Descartar',conteudo:'rascunho'})
    const old=await prepare('documento',[doc.id])
    await req('documentos',{acao:'salvar',doc:doc.id,base:1,resumo:'editou',conteudo:'mudou'})
    await remove(old,409)
    await remove(await prepare('documento',[doc.id]))
    await req('documentos',{acao:'ler',doc:doc.id},404)
    const add=async nome=>{
      if(online)return req('drive',{acao:'enviar',nome,conteudo:'um'})
      const r=await fetch(url+'/upload?'+new URLSearchParams({sala,nome}),{method:'POST',headers:{origin:url,'x-roda-ui':'1'},body:'um'})
      assert.equal(r.status,200)
      return r.json()
    }
    const f=await add('teste.txt'),g=await add('guardar.txt')
    await prepare('arquivo',[f.id,f.id],400)
    await prepare('arquivo',[f.id,'0000000000000000'],404)
    const unlinked=await prepare('arquivo',[f.id])
    const k=(acao,p)=>req('kanban',{acao,...p})
    let board
    if(online){
      await k('criar',{atividade:'A'})
      await k('criar',{atividade:'B'})
      await k('atualizar',{id:'K-001',base:1,depende_de:['K-002']})
      await k('relacionar',{id:'K-001',base:2,outro_id:'K-002'})
      await k('anexar',{id:'K-002',base:1,arquivo:f.id})
      await k('anexar',{id:'K-002',base:2,arquivo:g.id})
    }else{
      const row=(id,detail)=>encode({id,name:id,status:'A fazer',priority:'Alta',detail})
      board=await req('documentos',{acao:'criar',titulo:title,tipo:'Plano',conteudo:[empty().doc.conteudo,
        row('K-001','Depende de: K-002'),row('K-002',''),'','## Relações do Kanban','- K-001 ↔ K-002',
        '- K-002 ↔ drive:'+f.id,'- K-002 ↔ drive:'+g.id].join('\n')})
      await prepare('documento',[board.id],403)
    }
    await remove(unlinked,409)
    const files=await prepare('arquivo',[f.id])
    assert.deepEqual(files.afetados,['K-002'])
    await req('enviar',{texto:'Preservar este texto'})
    await remove(files)
    const card=await prepare('cartao',['K-002'])
    assert.deepEqual(card.anexos,[g.id])
    assert.deepEqual(card.bloqueia,['K-001'])
    await remove(card)
    const s=await req('sala')
    assert.deepEqual(s.cartoesExcluidos,['K-002'])
    assert.deepEqual(s.arquivos.map(f=>f.id),[g.id])
    assert((await req('ler')).mensagens.some(m=>m.texto==='Preservar este texto'))
    if(online){
      const [one]=(await k('listar')).cartoes
      assert.deepEqual(one.depende_de,[])
      assert.deepEqual(one.relacionados,[])
      assert.equal((await k('criar',{atividade:'C'})).id,'K-003')
      assert.equal((await db.prepare("SELECT count(*) n FROM memoria WHERE sala=? AND (ref=? OR ref LIKE ? OR ref='K-002')").bind(sala,f.id,doc.id+'@%').first()).n,0)
      for(let i=0;i<60&&await bucket.head(sala+'/'+f.id);i++)await delay(150)
      assert.equal(await bucket.head(sala+'/'+f.id),null)
      assert(await bucket.head(sala+'/'+g.id))
    }else{
      const model=parse(await req('documentos',{acao:'ler',doc:board.id}))
      assert.equal(model.cards.length,1)
      assert.deepEqual(prerequisite(model.cards[0]),[])
      assert.deepEqual(attachments(model,'K-002'),[])
      assert.equal(nextNumber(model.cards,s.cartoesExcluidos),3)
      await add('apagar.txt')
      await page.reload()
      await page.locator('.room[data-key="'+sala+'"]').first().click()
      await page.locator('#tabs [data-key=drive]').click()
      await page.setViewportSize({width:390,height:844})
      await page.locator('[data-do=cleanDrive]').click()
      await page.check('#cleanupAll')
      assert(await page.locator('#modal').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
      const submit=()=>page.locator('#modal [type=submit]').click()
      await submit()
      await page.locator('#modal .modal-foot [data-do=close]').click()
      await page.locator('#modal.drive-cleanup .modal-foot [data-do=close]').click()
      assert.equal((await req('sala')).arquivos.length,2)
      await page.check('#pickAll')
      await page.click('#cleanSelected')
      await page.check('.confirm-cleanup input[required]')
      await submit()
      await page.getByText('Nenhum arquivo aqui ainda.').waitFor()
      assert.equal((await req('sala')).arquivos.length,0)
      await page.setViewportSize({width:1280,height:840})
      const temp=await req('documentos',{acao:'criar',tipo:'Nota',titulo:'Nota removível',conteudo:'Teste'})
      await page.locator('#tabs [data-key=docs]').click()
      await page.locator('#docs [data-do=deleteDoc][data-key="'+temp.id+'"]').click()
      await submit()
      await page.locator('#docs [data-do=deleteDoc]').waitFor({state:'hidden'})
      await page.locator('#tabs [data-key=board]').click()
      await page.locator('#board [data-do=taskEdit][data-key="K-001"]').first().click()
      await page.fill('#modal input[name=name]','Alteração sem salvar')
      await page.click('#modal [data-do=deleteCard]')
      await page.click('.confirm-cleanup .modal-foot [data-do=close]')
      assert.equal(await page.inputValue('#modal input[name=name]'),'Alteração sem salvar')
      await page.click('#modal [data-do=deleteCard]')
      await page.waitForSelector('#modal.confirm-cleanup')
      await submit()
      await page.locator('#board [data-do=taskEdit][data-key="K-001"]').first().waitFor({state:'hidden'})
      assert.equal((await req('sala')).cartoesExcluidos.length,2)
    }
    console.log('OK · limpeza com confirmação, conflitos, documentos, vínculos e IDs · '+(online?'D1 e R2':'SQLite e celular'))
  }
}
