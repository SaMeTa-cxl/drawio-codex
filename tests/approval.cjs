'use strict'
// Real Edge, extension storage, and draw.io transactions. Only model replies are simulated.
const assert=require('node:assert/strict'),open=require('./browser.cjs'),panel=require('./shadow.cjs')
;(async()=>{
 const c=await open()
 try{
  const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker')
  const tab=await c.newPage()
  await tab.goto('https://app.diagrams.net/?splash=0&ui=kennedy&local=1&lang=zh',{waitUntil:'domcontentloaded',timeout:45000})
  await tab.waitForSelector('.geDiagramContainer')
  await tab.bringToFront()
  await tab.waitForTimeout(650)
  await w.evaluate(()=>{
   const fake=()=>{
    let receive,timer
    return {onMessage:{addListener(fn){receive=fn}},onDisconnect:{addListener(){}},
     disconnect(){clearTimeout(timer)},
     postMessage(m){
      if(m.type==='ping')return receive({ready:true})
      if(m.type==='cancel'){clearTimeout(timer);return receive({cancelled:true})}
      if(m.prompt==='请求失败')return receive({error:'测试错误'})
      if(m.prompt.startsWith('批量')){
       const changes=m.cells.filter(c=>c.id.startsWith('bulk-')).flatMap(c=>[
        {op:'rename',id:c.id,text:'Label '+c.id.slice(5)},
        {op:'style',id:c.id,key:'fontSize',value:'14'}
       ])
       if(m.prompt==='批量删除')changes.push({op:'remove',id:'test'})
       if(m.prompt==='批量无效')changes.push({op:'rename',id:'absent',text:'bad'})
       return receive({reply:'翻译整页',changes})
      }
      const ren={op:'rename',id:'test',text:'改名成功'}
      const del={op:'remove',id:'test'}
      const changes=m.prompt==='删除'?[del]:m.prompt==='混合'?[ren,del]:[ren,{op:'move',id:'test',dx:10,dy:0}]
      timer=setTimeout(()=>receive({reply:'测试建议',changes}),m.prompt==='延迟'?1250:m.prompt==='等待测试'?6000:20)
     }}
   }
   chrome.runtime.connectNative=fake
   if(chrome.runtime.connectNative!==fake)throw Error('No native stub')
  })
  await tab.evaluate(()=>{
   const host=document.querySelector('.geDiagramContainer'),proto=Graph.prototype
   const desc=Object.getOwnPropertyDescriptor(proto,'getView'),get=proto.getView
   proto.getView=function(...args){if(this.container===host)window.demoGraph=this;return get.apply(this,args)}
   try{
    for(const el of [host,host.querySelector('svg'),host.querySelector('svg g')]){
     for(const type of ['pointermove','mousemove'])el?.dispatchEvent(new (type==='pointermove'?PointerEvent:MouseEvent)(type,{bubbles:true,clientX:250,clientY:250,pointerType:'mouse'}))
    }
   }finally{if(desc)Object.defineProperty(proto,'getView',desc);else delete proto.getView}
   const g=window.demoGraph
   g.setSelectionCell(g.insertVertex(g.getDefaultParent(),'test','原名',120,200,240,60))
  })
  async function show(){
   await tab.locator('[data-local-codex]').click()
   const dock=await panel(tab)
   await dock.waitFor('!!this.querySelector("#status.ok")')
   return dock
  }
  let d=await show()
  const value=()=>tab.evaluate(()=>{const cell=demoGraph.model.getCell('test');return cell?[cell.value,cell.geometry.x]:null})
  const policy=()=>d.evaluate('this.querySelector("#approval").dataset.mode')
  const choose=async k=>{await d.click('[data-approval="'+k+'"]');assert.equal(await policy(),k)}
  async function send(t){
   await d.click('#input');await tab.keyboard.press('Control+a');await tab.keyboard.insertText(t);await d.click('#send')
  }
  const review=()=>d.waitFor('!!this.querySelector(".review:not([hidden])")')
  const done=()=>d.waitFor('!this.querySelector("#send").disabled&&!this.querySelector("#send.stop")&&!this.querySelector(".review")')
  async function undo(){
   await d.click('#hideDock')
   await tab.evaluate(()=>demoGraph.container.focus())
   await tab.keyboard.press('Control+z');await tab.waitForTimeout(200)
   assert.deepEqual(await value(),['原名',120])
   await tab.evaluate(()=>demoGraph.setSelectionCell(demoGraph.model.getCell('test')))
   await tab.locator('[data-local-codex]').click()
  }
  assert.equal(await policy(),'manual')
  const idle=()=>d.waitFor('this.querySelector("#thinking").hidden && this.querySelector("#elapsed").hidden && !this.querySelector("#elapsed").textContent && !this.querySelector("#composer.busy")')
  const thinking=()=>d.waitFor('!!this.querySelector("#thinking:not([hidden])") && this.querySelector("#phase").textContent==="Codex 正在思考"')
  await send('等待测试');await thinking()
  await d.click('#foldDock')
  await d.waitFor('this.querySelector("#foldStatus").innerText==="处理中…" && this.querySelector("#foldStatus").getBoundingClientRect().width>0')
  await d.click('#foldDock');await thinking()
  assert.equal(await d.evaluate('this.querySelector(".pulse").getAnimations({subtree:true}).length'),3)
  await d.waitFor('this.querySelector("#elapsed").textContent.includes("00:01")')
  if(process.env.TEST_SCREENSHOT)await tab.locator('[data-local-codex-panel]').screenshot({path:process.env.TEST_SCREENSHOT})
  await d.click('#hideDock');await tab.locator('[data-local-codex]').click();await thinking()
  await tab.emulateMedia({reducedMotion:'reduce'})
  await d.waitFor('!this.querySelector(".pulse").getAnimations({subtree:true}).length')
  await d.click('#send');await idle()
  assert.equal(await d.evaluate('this.querySelector("#input").value'),'等待测试')
  await tab.emulateMedia({reducedMotion:'no-preference'})
  await send('请求失败');await d.waitFor('this.querySelector("#message").textContent==="测试错误"');await idle()
  console.log('PASS activity, timer, reopen, reduced motion, stop and error cleanup')
  await send('延迟');await d.click('#foldDock');await review()
  await d.waitFor('this.querySelector("#foldStatus").innerText==="待确认"')
  await d.click('#foldDock');assert.deepEqual(await value(),['原名',120])
  await idle()
  await d.click('.reviewActions .primary');await done();assert.deepEqual(await value(),['改名成功',130]);await undo()
  console.log('PASS manual, single undo')
  await choose('smart');await send('修改');await done();assert.deepEqual(await value(),['改名成功',130]);await undo()
  await send('混合');await review();assert.deepEqual(await value(),['原名',120]);await d.click('.reviewActions button')
  console.log('PASS smart, mixed deletion held in full')
  await choose('auto')
  await send('删除');await done();assert.equal(await value(),null);await undo()
  console.log('PASS automatic deletion and undo')
  await d.click('#ask');await send('修改');await done();assert.deepEqual(await value(),['原名',120]);await d.click('#edit')
  await send('延迟');await d.waitFor('!!this.querySelector("#send.stop")');await d.click('#send');await tab.waitForTimeout(1450)
  assert.deepEqual(await value(),['原名',120])
  console.log('PASS ask never edits, stop')
  await send('延迟')
  await thinking()
  await tab.evaluate(()=>demoGraph.model.setValue(demoGraph.model.getCell('test'),'手动修改'))
  await review();assert.deepEqual(await value(),['手动修改',120])
  assert.match(await d.evaluate('this.querySelector("#message").innerText'),/自动应用已暂停/)
  await d.click('.reviewActions button');await done()
  console.log('PASS concurrent manual change kept')
  await tab.evaluate(()=>{
   const g=demoGraph
   g.model.beginUpdate()
   try{
    for(let i=0;i<100;i++)g.insertVertex(g.getDefaultParent(),'bulk-'+i,'标签'+i,20+i%10*65,40+Math.floor(i/10)*40,60,32,'fontSize=18;')
   }finally{g.model.endUpdate()}
   g.clearSelection()
  })
  const checkBulk=async changed=>assert.ok(await tab.evaluate(changed=>{
   for(let i=0;i<100;i++){
    const cell=demoGraph.model.getCell('bulk-'+i)
    if(cell?.value!==(changed?'Label ':'标签')+i||Number(demoGraph.getCellStyle(cell).fontSize)!==(changed?14:18))return false
   }
   return true
  },changed))
  await d.evaluate('this.querySelector("#scope").value="page"')
  assert.equal(await d.evaluate('this.querySelector("#scope").value'),'page')
  await choose('manual');await send('批量翻译');await review()
  assert.equal(await d.evaluate('this.querySelector(".reviewActions .primary").textContent'),'应用全部 200 项')
  const rows=()=>d.evaluate('this.querySelectorAll(".review li").length')
  assert.equal(await rows(),80)
  await d.click('.review .more');assert.equal(await rows(),160)
  await d.click('.review .more');assert.equal(await rows(),200)
  assert.equal(await d.evaluate('this.querySelector(".review .more").offsetHeight'),0)
  await d.click('.reviewActions .primary');await done();await checkBulk(true)
  await tab.evaluate(()=>demoGraph.container.focus())
  await tab.keyboard.press('Control+z');await tab.waitForTimeout(200);await checkBulk(false)
  console.log('PASS 200 edits, progressive review and one undo')
  await choose('smart');await send('批量删除');await review()
  assert.match(await d.evaluate('this.querySelector(".review b").textContent'),/201 .*含删除/)
  await checkBulk(false);assert.deepEqual(await value(),['手动修改',120]);await d.click('.reviewActions button')
  await choose('auto');await send('批量无效');await review();await checkBulk(false)
  assert.match(await d.evaluate('this.querySelector("#message").innerText'),/自动应用已暂停.*不存在/)
  await d.click('.reviewActions button')
  await send('批量翻译');await done();await checkBulk(true)
  console.log('PASS deletion and invalid reference beyond preview, full automatic apply')
  await d.close()
  await tab.reload({waitUntil:'domcontentloaded'});await tab.waitForSelector('.geDiagramContainer')
  d=await show()
  await d.waitFor('this.querySelector("#approval").dataset.mode==="auto"')
  await w.evaluate(()=>chrome.storage.local.set({drawioEditApproval:'invalid'}))
  await d.waitFor('this.querySelector("#approval").dataset.mode==="manual"')
  console.log('PASS saved setting, invalid setting falls back to manual')
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
