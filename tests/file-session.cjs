'use strict'
// Independent profile with real draw.io LocalFile objects and controlled model replies.
const open=require('./browser.cjs'),panel=require('./shadow.cjs'),assert=require('node:assert/strict')
;(async()=>{
 const c=await open()
 try{
  const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker')
  const t=await c.newPage()
  const url='https://app.diagrams.net/?splash=0&local=1&lang=zh&ui=kennedy'
  async function setup(){
   await t.goto(url,{waitUntil:'domcontentloaded',timeout:45000})
   await t.waitForSelector('.geDiagramContainer');await t.bringToFront();await t.waitForTimeout(650)
   await w.evaluate(()=>{
    self.received=[]
    const method=()=>{
     let respond
     return {
      onMessage:{addListener(f){respond=f}},onDisconnect:{addListener(){}},disconnect(){},
      postMessage(m){
       if(m.type==='ping')return respond({ready:true,visualReview:true})
       if(m.visualReview)return respond({reply:'VISUAL_OK',changes:[]})
       if(m.type==='cancel')return
       self.received.push([m.prompt,...m.history.map(t=>t.question)])
       const changes=m.mode==='ask'?[]:[{op:'rename',id:'target',text:'错误改动'}]
       setTimeout(()=>{try{respond({reply:'答复 '+m.prompt,changes})}catch{}},m.prompt==='迟到回复'?1650:10)
      }
     }
    }
    chrome.runtime.connectNative=method
    if(chrome.runtime.connectNative!==method)throw Error('native stub unavailable')
   })
   await t.evaluate(()=>{
    const proto=Graph.prototype,own=Object.getOwnPropertyDescriptor(proto,'getView'),get=proto.getView
    const host=document.querySelector('.geDiagramContainer')
    proto.getView=function(...args){if(this.container===host)window.graphTest=this;return get.apply(this,args)}
    try{for(const el of [host,host.querySelector('svg'),host.querySelector('svg g')]){
     for(const k of ['pointermove','mousemove'])el?.dispatchEvent(new (k==='pointermove'?PointerEvent:MouseEvent)(k,{bubbles:true,clientX:250,clientY:250,pointerType:'mouse'}))
    }}finally{if(own)Object.defineProperty(proto,'getView',own);else delete proto.getView}
    const g=window.graphTest,old=EditorUi.prototype.getCurrentFile
    EditorUi.prototype.getCurrentFile=function(){window.uiTest=this;return old.apply(this,arguments)}
    try{g.getGlobalVariable('filename')}finally{EditorUi.prototype.getCurrentFile=old}
    const ui=window.uiTest
    const docs=new Map()
    const cell=g.insertVertex(g.getDefaultParent(),'target','原始文字',100,180,250,55)
    window.setDoc=(code,reopen=false,quiet=false)=>{
     // All files deliberately have identical URLs, cell IDs, text, and geometry.
     const name=code==='B'?'B.drawio':code==='U'?'未命名绘图':'A.drawio'
     if(reopen||!docs.has(code))docs.set(code,new LocalFile(ui,'',name,code==='U'))
     ui.setCurrentFile(docs.get(code))
     ui.pages[0].getId=()=>code+'-page-id'
     g.setSelectionCell(cell)
     if(!quiet)document.title=name+' - draw.io'
    }
    window.setDoc('A')
   })
   await t.locator('[data-local-codex]').click()
   const d=await panel(t)
   await d.waitFor('!!this.querySelector("#status.ok") && this.querySelector("#fileState").textContent==="文件会话"')
   return d
  }
  let d=await setup()
  const feed=()=>d.evaluate('this.querySelector("#feed").innerText')
  const draft=()=>d.evaluate('this.querySelector("#input").value')
  const last=()=>w.evaluate(()=>self.received.at(-1))
  async function change(code,reopen=false){
   await t.evaluate(([name,again])=>setDoc(name,again),[code,reopen])
   const title=code==='B'?'B.drawio':code==='U'?'未命名绘图':'A.drawio'
   await d.waitFor('this.querySelector("#fileName").textContent==='+JSON.stringify(title)+' && !this.querySelector("#reset").disabled && !!this.querySelector("#status.ok")')
  }
  async function type(text){
   await d.click('#input');await t.keyboard.press('Control+a');await t.keyboard.insertText(text)
  }
  async function question(text){
   await d.click('#ask');await type(text);await d.click('#send')
   await d.waitFor('this.querySelector("#feed").innerText.includes('+JSON.stringify('答复 '+text)+')')
  }
  await question('A1');await type('A的草稿')
  await change('B');assert.equal(await draft(),'');assert.doesNotMatch(await feed(),/A1/)
  await question('B1');assert.deepEqual(await last(),['B1'])
  await change('A');assert.equal(await draft(),'A的草稿');assert.match(await feed(),/答复 A1/)
  await question('A2');assert.deepEqual(await last(),['A2','A1'])
  console.log('PASS same URL, session isolation, draft, context')
  await change('B');await change('C');assert.doesNotMatch(await feed(),/A1|A2|B1/)
  await question('C1');assert.deepEqual(await last(),['C1'])
  await change('A');await d.waitFor('this.querySelector("#feed").innerText.includes("答复 A2")')
  await d.click('#edit');await type('确认建议');await d.click('#send')
  await d.waitFor('!!this.querySelector(".review")')
  await change('B');assert.equal(await d.evaluate('!!this.querySelector(".review")'),false)
  await change('A');await d.waitFor('!!this.querySelector(".review")')
  await d.click('.reviewActions button')
  console.log('PASS same file name with distinct page ID, pending review isolation')
  await d.click('[data-approval="auto"]')
  await type('迟到回复');await d.click('#send')
  await d.waitFor('this.querySelector("#feed").innerText.includes("迟到回复")')
  assert.equal(await d.evaluate('this.querySelector("#thinking").hidden'),false)
  await change('B');await t.waitForTimeout(1900)
  assert.ok(await d.evaluate('this.querySelector("#thinking").hidden && this.querySelector("#elapsed").hidden'))
  assert.equal(await t.evaluate(()=>graphTest.model.getCell('target').value),'原始文字')
  assert.doesNotMatch(await feed(),/迟到回复/)
  const previous=await w.evaluate(async()=>{
   const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
   return (await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:drawioAction,args:['read','selection']}))[0].result
  })
  await t.evaluate(()=>setDoc('A',false,true))
  const prevented=await w.evaluate(async prev=>{
   const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
   return (await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:drawioAction,args:['apply','selection',prev.revision,[{op:'rename',id:'target',text:'错误'}],prev.instance]}))[0].result
  },previous)
  assert.match(prevented.error,/文件已切换/);assert.equal(await t.evaluate(()=>graphTest.model.getCell('target').value),'原始文字')
  console.log('PASS cancellation, stale reply ignored, atomic document guard')
  await change('U');assert.equal(await d.evaluate('this.querySelector("#fileState").textContent'),'临时会话')
  await question('私有临时内容')
  await change('A');await d.click('#reset');await d.waitFor('!this.querySelector(".bubble")')
  await change('B');assert.match(await feed(),/B1/)
  await d.close()
  await t.goto('about:blank')
  d=await setup()
  assert.doesNotMatch(await feed(),/A1|A2|B1|私有临时内容/)
  await change('B');assert.match(await feed(),/答复 B1/)
  await question('B2');assert.deepEqual(await last(),['B2','B1'])
  const stored=await w.evaluate(()=>chrome.storage.local.get('drawioFileHistory'))
  assert.doesNotMatch(JSON.stringify(stored),/私有临时内容|A的草稿|原始文字|迟到回复|A1|A2/)
  console.log('PASS reload, reset only one file, temporary session and no canvas storage')
  await change('U');await question('保存前的消息')
  await t.evaluate(()=>{
   const file=uiTest.getCurrentFile()
   file.title='首次保存.drawio';file.mode=App.MODE_DEVICE
   document.title=file.title
  })
  await d.waitFor('this.querySelector("#fileName").textContent==="首次保存.drawio" && this.querySelector("#fileState").textContent==="文件会话"')
  await question('保存后的消息');assert.deepEqual(await last(),['保存后的消息','保存前的消息'])
  await t.evaluate(()=>{uiTest.setCurrentFile(null);document.title='draw.io'})
  await d.waitFor('this.querySelector("#fileName").textContent==="请打开绘图文件"')
  assert.doesNotMatch(await feed(),/保存后的消息/)
  assert.equal(await d.evaluate('this.querySelector("#send").disabled'),true)
  console.log('PASS first save and file close')
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
