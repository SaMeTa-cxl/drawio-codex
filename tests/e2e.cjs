const open=require('./browser.cjs'),assert=require('node:assert/strict')
;(async()=>{
 const ctx=await open()
 try{
 const tab=await ctx.newPage()
 await tab.goto('https://app.diagrams.net/?splash=0&ui=kennedy&local=1&lang=zh',{waitUntil:'domcontentloaded',timeout:45000})
 await tab.waitForSelector('.geDiagramContainer',{timeout:30000});await tab.waitForTimeout(800)
 await tab.evaluate(()=>{
  const host=document.querySelector('.geDiagramContainer'),d=Object.getOwnPropertyDescriptor(Graph.prototype,'getView'),o=Graph.prototype.getView
  Graph.prototype.getView=function(...args){if(this.container===host)window.gtest=this;return o.apply(this,args)}
  try{for(let c of [host,host.querySelector('svg'),host.querySelector('svg g')])for(let name of ['pointermove','mousemove'])c?.dispatchEvent(new (name==='pointermove'?PointerEvent:MouseEvent)(name,{bubbles:true,clientX:250,clientY:250,pointerType:'mouse'}))}
  finally{if(d)Object.defineProperty(Graph.prototype,'getView',d);else delete Graph.prototype.getView}
  const g=window.gtest
  const c=g.insertVertex(g.getDefaultParent(),'demo1','初始标题',120,200,260,60,'rounded=1;html=1;')
  g.insertVertex(g.getDefaultParent(),'other','未选中的内容',110,380,230,70)
  g.setSelectionCell(c)
 })
 await tab.bringToFront()
 await tab.locator('[data-local-codex]').click({timeout:5000})
 await tab.waitForTimeout(650)

 const dock=await require('./shadow.cjs')(tab)
 await dock.waitFor('!!this.querySelector("#status.ok")')
 await dock.click('#input')
 await tab.keyboard.insertText('只将选中图形的文字改为联合调度器，不要改动样式。')
 await dock.click('#send');await tab.waitForTimeout(900);console.log('sent',await dock.evaluate('this.getElementById("feed").innerText.slice(-130)'))
 await dock.waitFor('!!this.querySelector(".review") || !this.querySelector("#message").hidden || !!this.querySelector(".answer")',90000)
 console.log('reply',await dock.evaluate('this.getElementById("feed").innerText.slice(-250)'),await dock.evaluate('this.getElementById("message").textContent'))
 assert.equal(await tab.evaluate(()=>gtest.model.getCell("demo1").value),'初始标题')
 await dock.click('.reviewActions .primary')
 await dock.waitFor('!this.querySelector(".review") || !this.querySelector("#message").hidden')
 console.log('applied',await dock.evaluate('this.getElementById("message").textContent'))
 assert.deepEqual(await tab.evaluate(()=>['demo1','other'].map(id=>gtest.model.getCell(id).value)),['联合调度器','未选中的内容'])
 await dock.click('#hideDock')
 await tab.evaluate(()=>{gtest.container.focus()});await tab.keyboard.press('Control+z');await tab.waitForTimeout(400)
 assert.equal(await tab.evaluate(()=>gtest.model.getCell("demo1").value),'初始标题')
 console.log('PASS: live Codex suggestion, confirmation, selection preserved, undo')
 }finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
