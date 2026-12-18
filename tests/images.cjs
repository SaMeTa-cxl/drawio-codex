'use strict'
const assert=require('node:assert/strict'),open=require('./browser.cjs'),panel=require('./shadow.cjs')
;(async()=>{
 const c=await open(),live=process.env.LIVE_IMAGE==='1'
 try{
  const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker')
  if(!live)await w.evaluate(()=>{
   self.received=[]
   chrome.runtime.connectNative=()=>{
    let receive
    return {disconnect(){},onDisconnect:{addListener(){}},onMessage:{addListener(fn){receive=fn}},postMessage(m){
     if(m.type==='ping')return receive({ready:true,imageInput:true,models:[{slug:'gpt-test',levels:['low','high']}]})
     if(m.type==='cancel')return receive({cancelled:true})
     self.received.push([m.model,m.effort,m.images?.length,m.mode,m.cells.length])
     if(m.prompt==='wait')return
     if(m.prompt==='fail')return receive({error:'failed'})
     receive({reply:'ok',changes:[]})
    }}
   }
  })
  const tab=await c.newPage()
  await tab.goto('https://app.diagrams.net/?splash=0&ui=kennedy&local=1&lang=zh',{waitUntil:'domcontentloaded',timeout:45000})
  await tab.waitForSelector('.geDiagramContainer');await tab.bringToFront();await tab.waitForTimeout(700)
  await tab.locator('[data-local-codex]').click()
  const d=await panel(tab),q=s=>'this.querySelector('+JSON.stringify(s)+')'
  await d.waitFor('!!this.querySelector("#status.ok") && !this.querySelector("#send").disabled',15000)
  const set=async(sel,value)=>{
   await d.evaluate('('+q(sel)+'.value='+JSON.stringify(value)+','+q(sel)+'.dispatchEvent(new Event("change")))')
   await tab.waitForTimeout(150);assert.equal(await d.evaluate(q(sel)+'.value'),value)
  }
  const model=live?'gpt-6.3-astra':'gpt-test'
  await set('#model',model);await set('#effort','high')
  const img=Buffer.from(await tab.evaluate(()=>{
   const a=document.createElement('canvas');a.width=480;a.height=160
   const g=a.getContext('2d');g.fillStyle='white';g.fillRect(0,0,480,160);g.fillStyle='navy';g.font='bold 100px Arial';g.fillText('739526',40,120)
   return a.toDataURL().split(',')[1]
  }),'base64')
  const pick=async n=>{
   const [f]=await Promise.all([tab.waitForEvent('filechooser',{timeout:4000}),d.click('#attach')])
   await f.setFiles(Array.from({length:n},(_,i)=>({name:'sample'+i+'.png',mimeType:'image/png',buffer:img})))
  }
  const count=n=>d.waitFor('this.querySelectorAll(".photo").length==='+n+'&&!this.querySelector("#send").disabled')
  const send=async text=>{
   await d.click('#input');await tab.keyboard.press('Control+a')
   if(text)await tab.keyboard.insertText(text);else await tab.keyboard.press('Backspace')
   await d.click('#send')
  }
  await pick(1);await count(1)
  if(process.env.TEST_SCREENSHOT)await tab.locator('[data-local-codex-panel]').screenshot({path:process.env.TEST_SCREENSHOT})
  if(live){
   await d.click('#ask');await send('只返回参考图中六位数字，不输出其他内容。')
   await d.waitFor('!!this.querySelector(".answer")||!this.querySelector("#message").hidden',120000)
   assert.match(await d.evaluate('this.querySelector(".answer")?.textContent||this.querySelector("#message").textContent'),/739526/)
   await count(0);console.log('PASS live Codex image recognition with model, effort and empty selection')
  }else{
   await pick(2);await count(3);await d.click('.photo button');await count(2)
   for(const kind of ['paste','drop']){
    await d.evaluate('(()=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob("'+img.toString('base64')+'"),c=>c.charCodeAt(0))],"test.png",{type:"image/png"}));return '+q('#input')+'.dispatchEvent(new '+(kind==='paste'?'ClipboardEvent("paste",{clipboardData:dt':'DragEvent("drop",{dataTransfer:dt')+',bubbles:true,cancelable:true}))})()')
    await count(kind==='paste'?3:4)
   }
   assert.equal(await d.evaluate(q('#attach')+'.disabled'),true)
   await send('wait');await d.waitFor('this.querySelector("#phase").textContent==="Codex 正在思考"')
   assert.equal(await d.evaluate('this.querySelectorAll("#images .photo").length'),0)
   assert.equal(await d.evaluate(q('#input')+'.value'),'')
   await d.click('#send');await count(4)
   await send('fail');await d.waitFor('this.querySelector("#message").textContent==="failed"');await count(4)
   await send('');await d.waitFor('!!this.querySelector(".answer")');await count(0)
   assert.deepEqual(await w.evaluate(()=>self.received.at(-1)),[model,'high',4,'ask',0])
   await d.evaluate('this.querySelector("#scope").value="page"')
   await send('下一条');await d.waitFor('this.querySelectorAll(".answer").length===2')
   assert.ok(await w.evaluate(()=>self.received.at(-1)[2]===undefined))
   assert.ok(!JSON.stringify(await w.evaluate(()=>chrome.storage.local.get())).includes('iVBOR'))
   await tab.reload({waitUntil:'domcontentloaded'});await tab.waitForSelector('.geDiagramContainer')
   await tab.locator('[data-local-codex]').click()
   const reopened=await panel(tab)
   await reopened.waitFor('this.querySelector("#model").value==="gpt-test"&&this.querySelector("#effort").value==="high"')
   console.log('PASS attach, paste, drop, remove, cancel, retry, image-only, storage and preferences')
  }
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
