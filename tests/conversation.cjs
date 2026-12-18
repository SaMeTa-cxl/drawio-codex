'use strict'
const assert=require('node:assert/strict'),open=require('./browser.cjs'),panel=require('./shadow.cjs')
;(async()=>{
 const c=await open()
 try{
  const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker')
  await w.evaluate(()=>{
   self.calls=[]
   chrome.runtime.connectNative=()=>{
    let receive
    return {onMessage:{addListener(fn){receive=fn}},onDisconnect:{addListener(){}},disconnect(){},
     postMessage(m){
      if(m.type==='ping')return receive({ready:true,imageInput:true,diagramImage:true,visualReview:true})
      if(m.type==='cancel')return receive({cancelled:true})
      if(m.visualReview){self.previews=(self.previews||[]).concat([{cells:m.cells,image:m.diagramImage}]);return}
      self.calls.push([m.prompt,m.mode,m.cells[0]?.text,m.images?.length||0,m.history.at(-1)?.question])
      self.finish=receive
      if(m.progress){
       receive({progress:{id:'a',kind:'agent_message',done:true,text:'正在核对图中模块'}})
       receive({progress:{id:'b',kind:'web_search',done:false}})
       receive({progress:{id:'b',kind:'web_search',done:true}})
       receive({progress:{id:'c',kind:'reasoning',text:'filtered'}})
      }
     }}
   }
  })
  const t=await c.newPage()
  await t.setViewportSize({width:1350,height:930})
  await t.goto('https://app.diagrams.net/?splash=0&ui=kennedy&local=1&lang=zh',{waitUntil:'domcontentloaded',timeout:45000})
  await t.waitForSelector('.geDiagramContainer');await t.bringToFront();await t.waitForTimeout(600)
  await t.locator('[data-local-codex]').click()
  const d=await panel(t)
  await d.waitFor('!!this.querySelector("#status.ok")&&!this.querySelector("#input").disabled')
  await t.evaluate(()=>{
   const g=document.querySelector('.geDiagramContainer')[Symbol.for('drawio.codex.editor.v1')].ui.editor.graph
   g.setSelectionCell(g.insertVertex(g.getDefaultParent(),'box','原始',100,100,80,50))
  })
  const write=async text=>{await d.click('#input');await t.keyboard.insertText(text)}
  const press=async text=>{await write(text);await t.keyboard.press('Control+Enter')}
  const finish=msg=>w.evaluate(x=>self.finish(x),msg)
  const calls=()=>w.evaluate(()=>self.calls)
  const draft=()=>d.evaluate('this.querySelector("#input").value')
  const waitCall=async n=>{
   for(let i=0;i<65;i++){if((await calls()).length===n)return;await t.waitForTimeout(90)}
   throw Error(JSON.stringify(await calls())+' '+await d.evaluate('this.querySelector("#message").textContent'))
  }
  await press('第一条');await waitCall(1)
  await d.waitFor('this.querySelector(".trace[open]")?.innerText.includes("联网搜索 · 完成")')
  assert.equal(await d.evaluate('this.querySelectorAll(".trace li").length'),3)
  assert.doesNotMatch(await d.evaluate('this.querySelector(".trace").textContent'),/filtered/)
  await d.click('#ask')
  await write('第二条');await d.click('#enqueue');await press('移除我')
  await d.click('#queueTitle');await d.click('#queueItems li:last-child button')
  await press('第三条');await write('下一条草稿')
  assert.equal((await calls()).length,1)
  const md=['## 结果','**加粗** 和 [来源](https://example.org/abc)','- 优化一','- 优化二','','|A|B|','|---|---|','|1|2|','','~~~js','const n = 1','~~~','','<img src=x onerror=alert(1)> [bad](javascript:alert(2)) ![image](https://example.org/z)'].join('\n')
  await finish({reply:md,changes:[{op:'rename',id:'box',text:'新版'}]})
  const preview=async n=>{
   for(let i=0;i<70;i++){
    const p=await w.evaluate(i=>self.previews?.[i],n-1)
    if(p)return p
    await t.waitForTimeout(80)
   }
   throw Error(await d.evaluate('this.querySelector("#message").textContent||this.querySelector("#feed").innerText.slice(-180)'))
  }
  const liveText=()=>t.evaluate(()=>document.querySelector('.geDiagramContainer')[Symbol.for('drawio.codex.editor.v1')].ui.editor.graph.model.getCell('box').value)
  const a=await preview(1)
  assert.equal(a.cells[0].text,'新版')
  assert.ok(a.image.startsWith('iVBOR'))
  assert.equal(await liveText(),'原始')
  assert.ok(!await d.evaluate('!!this.querySelector(".answer,.review")'))
  await finish({reply:'文字偏挤',changes:[{op:'resize',id:'box',width:180,height:50}]})
  const b=await preview(2)
  assert.equal(b.cells[0].width,180);assert.notEqual(a.image,b.image)
  assert.equal(await liveText(),'原始')
  await finish({reply:'VISUAL_OK',changes:[]})
  await d.waitFor('!!this.querySelector(".review")')
  assert.equal(await liveText(),'原始')
  assert.ok(await d.evaluate('this.querySelector(".trace").open===false'))
  assert.deepEqual(await d.evaluate('["h3","strong","ul li","table td","pre code","img","a[href^=javascript]"].map(s=>this.querySelectorAll(".answer "+s).length)'),[1,1,2,2,1,0,0])
  assert.equal(await d.evaluate('this.querySelector(".answer a").rel'),'noopener noreferrer')
  assert.equal((await calls()).length,1)
  await d.click('.reviewActions .primary');await waitCall(2)
  assert.deepEqual((await calls())[1],['第二条','ask','新版',0,'第一条'])
  await finish({reply:'第二条完成',changes:[]});await waitCall(3)
  assert.equal((await calls())[2][0],'第三条')
  await finish({reply:'第三条完成',changes:[]})
  await d.waitFor('this.querySelector("#thinking").hidden')
  assert.equal(await draft(),'下一条草稿')
  console.log('PASS Markdown, safe links, progress, FIFO, remove, wait for review, fresh canvas and draft')
  await d.click('#send');await waitCall(4);await write('保留草稿')
  await finish({error:'测试错误'})
  await d.waitFor('!this.querySelector("#resumeQueue").hidden')
  assert.equal(await draft(),'保留草稿')
  await d.click('#resumeQueue');await waitCall(5)
  assert.equal((await calls())[4][0],'下一条草稿')
  await d.click('#send')
  assert.equal(await draft(),'保留草稿')
  assert.ok(await d.evaluate('this.querySelector("#queue").open'))
  await d.click('#queueItems button')
  assert.ok(await d.evaluate('this.querySelector("#queue").hidden'))
  console.log('PASS failed and cancelled turns pause without replacing the next draft')
  await d.click('#edit');await d.click('[data-approval="auto"]')
  await d.click('#send');await waitCall(6)
  await finish({reply:'添加',changes:[{op:'add',id:'new1',text:'新模块',x:285,y:200,width:90,height:50,shape:'rect'}]})
  for(let n=3;n<=5;n++){
   const view=await preview(n)
   assert.equal(view.cells.find(c=>c.id==='new1').x,285+(n-3)*10)
   await finish({reply:'仍然重叠',changes:[{op:'move',id:'new1',dx:10,dy:0}]})
  }
  await d.waitFor('this.querySelector("#message").textContent.includes("复查未通过")')
  assert.equal(await liveText(),'新版')
  assert.equal(await t.evaluate(()=>document.querySelector('.geDiagramContainer')[Symbol.for('drawio.codex.editor.v1')].ui.editor.graph.getChildVertices().length),1)
  console.log('PASS independent visual previews, corrections, temporary IDs and blocking on third failure')
  await d.close()
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
