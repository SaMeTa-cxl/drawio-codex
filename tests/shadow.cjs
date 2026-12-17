const open=require('./browser.cjs'),assert=require('node:assert/strict'),fs=require('node:fs')
async function panel(tab){
 const c=await tab.context().newCDPSession(tab)
 const doc=(await c.send('DOM.getDocument',{depth:-1,pierce:true})).root
 const find=d=>d.attributes?.includes('data-local-codex-panel')?d:(d.children||[]).map(find).find(Boolean)
 const root=find(doc)?.shadowRoots?.[0];assert(root,'Panel shadow root missing')
 const id=(await c.send('DOM.resolveNode',{nodeId:root.nodeId})).object.objectId
 async function evaluate(expression){
  const result=await c.send('Runtime.callFunctionOn',{objectId:id,functionDeclaration:'function(){return ('+expression+')} ',returnByValue:true})
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception.description)
  return result.result.value
 }
 async function click(sel){
  const a=await evaluate('this.querySelector('+JSON.stringify(sel)+').getBoundingClientRect().toJSON()')
  assert(a.width>0&&a.height>0)
  await tab.mouse.click(a.x+a.width/2,a.y+a.height/2,{delay:65})
 }
 async function waitFor(expression,ms=7000){
  const deadline=Date.now()+ms
  while(Date.now()<deadline){if(await evaluate(expression))return;await tab.waitForTimeout(140)}
  throw Error('Timeout '+expression+' '+await evaluate('this.textContent.slice(-450)'))
 }
 return {click,evaluate,waitFor,close:()=>c.detach()}
}
module.exports=panel
if(require.main===module)(async()=>{
 const c=await open()
 try{
 const tab=await c.newPage()
 tab.on('pageerror',e=>console.log('editor:',e.message.slice(0,100)))
 await tab.setViewportSize({width:1440,height:810})
 await tab.route('https://app.diagrams.net/**',async r=>{
 if(!r.request().isNavigationRequest())return r.continue()
 const res=await r.fetch()
 await r.fulfill({response:res,headers:{...res.headers(),'Content-Security-Policy':"frame-src 'none'; object-src 'none'"}})
 })
 await tab.goto('https://app.diagrams.net/?splash=0&local=1&lang=zh&ui=atlas',{waitUntil:'domcontentloaded',timeout:40000})
 await tab.waitForSelector('.geDiagramContainer');await tab.waitForTimeout(600)
 await tab.bringToFront()
 const btn=tab.locator('[data-local-codex]');await btn.click({timeout:6000})
 await tab.waitForTimeout(850)
 const dock=await panel(tab)
 console.log('status',await dock.evaluate('this.getElementById("status")?.innerText'))
 if(process.env.TEST_SCREENSHOT)await tab.screenshot({path:process.env.TEST_SCREENSHOT,type:'jpeg',quality:92})
 await dock.waitFor('this.querySelector("#status.ok")!==null')
 assert.equal(tab.frames().filter(f=>f.url().startsWith('chrome-extension:')).length,0)
 console.log('no extension iframe')
 await dock.click('#input')
 await tab.keyboard.insertText('临时草稿')
 await tab.keyboard.press('Escape')
 await tab.locator('[data-local-codex-panel]').waitFor({state:'hidden',timeout:3000})
 await btn.click();assert.equal(await dock.evaluate('this.querySelector("#input").value'),'临时草稿')
 await dock.click('#hideDock')
 await tab.locator('[data-local-codex-panel]').waitFor({state:'hidden',timeout:3000})
 console.log('PASS: no iframe, native connection, draft preserved, reopen, close')
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
