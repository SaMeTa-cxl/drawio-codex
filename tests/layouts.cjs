const open=require('./browser.cjs'),assert=require('node:assert/strict')
;(async()=>{
 const c=await open();
 try {
 const modes=['atlas','simple','min','sketch','kennedy']
 const tabs=await Promise.all(modes.map(async k=>{
  const p=await c.newPage()
  await p.setViewportSize({width:1700,height:800})
  await p.goto('https://app.diagrams.net/?splash=0&local=1&offline=1&lang=zh&ui='+k,{waitUntil:'domcontentloaded',timeout:40000})
  const b=p.locator('[data-local-codex]')
  await b.waitFor({timeout:30000})
  return {p,b,k}
 }))
 for(const {p,b,k} of tabs){
  await p.bringToFront()
  for(const width of [1700,960,705,1700]){
   await p.setViewportSize({width,height:800});await p.waitForTimeout(350)
   const pos=await b.evaluate(btn=>{const r=btn.getBoundingClientRect(),c=document.querySelector('.geDiagramContainer').getBoundingClientRect();return [btn.dataset.placement,r.width,r.height,document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===btn,r.right<=c.right&&r.bottom<=c.bottom]})
   console.log(k,width,pos)
   assert(pos[3]&&pos[1]>45&&pos[2]>17)
   if(width===1700||width===705){
    await b.click({timeout:3500})
    await p.locator('[data-local-codex-panel]').waitFor({state:'visible'})
    const dock=await require('./shadow.cjs')(p)
    await dock.waitFor('!!this.querySelector("#status.ok")')
    await dock.click('#hideDock')
    await dock.close()
    await p.locator('[data-local-codex-panel]').waitFor({state:'hidden',timeout:4000})
   }
  }
  console.log(k,'PASS: opened, connected and closed')
 }
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
