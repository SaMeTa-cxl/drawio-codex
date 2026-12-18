const open=require('./browser.cjs'),panel=require('./shadow.cjs'),assert=require('node:assert/strict')
;(async()=>{
 const c=await open()
 try{
  const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker')
  await w.evaluate(()=>{
   chrome.runtime.connectNative=()=>{
    let respond
    return {onMessage:{addListener(fn){respond=fn}},onDisconnect:{addListener(){}},
     disconnect(){},postMessage(msg){if(msg.type==='ping')respond({ready:true})}}
   }
  })
  const t=await c.newPage()
  await t.setViewportSize({width:1440,height:900})
  await t.goto('https://app.diagrams.net/?splash=0&local=1&lang=zh&ui=kennedy',{waitUntil:'domcontentloaded',timeout:45000})
  await t.waitForSelector('.geDiagramContainer');await t.bringToFront()
  const toggle=t.locator('[data-local-codex]'),host=t.locator('[data-local-codex-panel]')
  await toggle.click()
  const dock=await panel(t)
  await dock.waitFor('!!this.querySelector("#status.ok") && !this.querySelector("#input").disabled')
  const box=()=>host.boundingBox()
  const drag=async(x,y)=>{
   const b=await box()
   await t.mouse.move(b.x+96,b.y+28);await t.mouse.down()
   await t.mouse.move(x+96,y+28,{steps:12});await t.mouse.up()
  }
  const initial=await box()
  await dock.click('#input');await t.keyboard.insertText('草稿')
  await drag(42,18)
  const moved=await box()
  assert.equal(moved.x,42);assert.equal(moved.y,18)
  await dock.click('#hideDock');await toggle.click()
  assert.deepEqual(await box(),moved)
  assert.equal(await dock.evaluate('this.querySelector("#input").value'),'草稿')
  await t.mouse.dblclick(138,46)
  assert.deepEqual(await box(),initial)
  await t.keyboard.press('ArrowLeft')
  assert.equal((await box()).x,initial.x-16)
  await t.keyboard.press('Home')
  assert.deepEqual(await box(),initial)
  await drag(-85,-25)
  assert.equal((await box()).x,8);assert.equal((await box()).y,8)
  await drag(988,102)
  await dock.click('#hideDock')
  await t.setViewportSize({width:600,height:590})
  await toggle.click()
  const small=await box()
  assert.ok(small.x>=7 && small.x+small.width<=593 && small.y>=7 && small.y+small.height<=583)
  await dock.click('#reset')
  await dock.waitFor('!this.querySelector("#input").value')
  await dock.close()
  console.log('PASS drag, capture, restore, keyboard, viewport bounds, header buttons and draft')
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
