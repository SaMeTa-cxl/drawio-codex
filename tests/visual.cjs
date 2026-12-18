'use strict'
const assert=require('node:assert/strict'),open=require('./browser.cjs')
async function setup(t){
 await t.setViewportSize({width:1920,height:1080})
 await t.goto('https://app.diagrams.net/?splash=0&ui=kennedy&local=1&lang=zh',{waitUntil:'domcontentloaded',timeout:45000})
 await t.waitForSelector('.geDiagramContainer');await t.bringToFront();await t.waitForTimeout(700)
 await t.locator('[data-local-codex]').click()
 const d=await require('./shadow.cjs')(t)
 await d.waitFor('!!this.querySelector("#status.ok")&&!this.querySelector("#send").disabled',15000)
 await t.evaluate(()=>{
  const host=document.querySelector('.geDiagramContainer'),g=window.demo=host[Symbol.for('drawio.codex.editor.v1')].ui.editor.graph
  const parent=g.getDefaultParent()
  g.model.beginUpdate()
  try{
   let prev
   for(let i=0;i<60;i++){
    const c=g.insertVertex(parent,'box'+i,'<b>模块 '+(i+1)+'</b>',40+170*(i%10),40+105*Math.floor(i/10),135,58,'html=1;rounded=1;fillColor=#2060D0;strokeColor=#103970;fontSize=17;fontColor=#FFFFFF;')
    if(i%10)g.insertEdge(parent,'edge'+i,'',prev,c,'endArrow=block;strokeColor=#103970;')
    prev=c
   }
   g.insertVertex(parent,'secret','NOT_IN_SELECTION',70,50,50,30,'fillColor=#FF0000;strokeColor=#FF0000;')
  }finally{g.model.endUpdate()}
  g.setSelectionCell(g.model.getCell('box0'))
 })
 return d
}
;(async()=>{
 const c=await open(),live=process.env.LIVE_VISUAL==='1'
 try{
  const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker')
  if(!live)await worker.evaluate(()=>{
   self.messages=[]
   chrome.runtime.connectNative=()=>{
    let callback
    return {disconnect(){},onDisconnect:{addListener(){}},onMessage:{addListener(fn){callback=fn}},postMessage(m){
     if(m.type==='ping')return callback({ready:true,imageInput:true,models:[],diagramImage:true})
     if(m.type==='ask'){
      self.messages.push({data:m.diagramImage,n:m.cells.length,photos:m.images?.length})
      callback({reply:'ok',changes:[]})
     }
    }}
   }
  })
  const t=await c.newPage(),d=await setup(t)
  await d.click('#ask')
  const send=async(text='检查布局')=>{
   const before=await d.evaluate('this.querySelectorAll(".answer").length')
   await d.click('#input');await t.keyboard.insertText(text);await d.click('#send')
   await d.waitFor('this.querySelectorAll(".answer").length>'+before+'||!this.querySelector("#message").hidden',live?120000:10000)
   assert.equal(await d.evaluate('this.querySelector("#message").textContent'),'')
   if(!live)return worker.evaluate(()=>self.messages.at(-1))
  }
  const last=()=>d.evaluate('Array.from(this.querySelectorAll(".answer")).at(-1).textContent')
  const stats=data=>t.evaluate(async data=>{
   const img=new Image();img.src='data:image/png;base64,'+data;await img.decode()
   const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height
   const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0)
   const pixels=ctx.getImageData(0,0,img.width,img.height).data
   let red=0,blue=0,whiteText=0
   for(let i=0;i<pixels.length;i+=4){
    if(pixels[i]>210&&pixels[i+1]<35&&pixels[i+2]<35)red++
    if(pixels[i]<75&&pixels[i+2]>170)blue++
    const x=i/4%img.width,y=Math.floor(i/4/img.width)
    if(pixels[i]>240&&pixels[i+2]>240&&x>img.width*.2&&x<img.width*.8&&y>img.height*.25&&y<img.height*.75)whiteText++
   }
   return [img.width,img.height,red,blue,whiteText]
  },data)
  assert.equal(await d.evaluate('this.querySelector("#visual").getAttribute("aria-checked")'),'false')
  if(!live)assert.equal((await send()).data,undefined)
  await d.click('#visual')
  if(process.env.TEST_SCREENSHOT)await t.locator('[data-local-codex-panel]').screenshot({path:process.env.TEST_SCREENSHOT})
  if(live){
   await t.evaluate(()=>demo.model.setValue(demo.model.getCell('box0'),'<span style="color:#ffef22;font-weight:bold">DEMO</span>'))
   await send('只根据第一张图里 DEMO 四个字实际的文字颜色回答，红、黄、白、黑四选一，只返回一个汉字。')
   const reply=await last();assert.match(reply,/黄/);console.log('PASS real Codex recognized inline text color from rendered selection')
   return
  }
  const first=await send()
  assert.equal(first.n,1)
  const a=await stats(first.data);console.log('selection',a)
  assert.ok(a[0]>390&&a[0]<500&&a[2]===0&&a[3]>30000&&a[4]>120)
  assert.equal(await t.evaluate(()=>demo.getSelectionCell().id),'box0')
  await t.evaluate(()=>demo.zoomTo(.5))
  const zoomed=await stats((await send()).data)
  assert.ok(Math.abs(zoomed[0]-a[0])<6&&zoomed[2]===0)
  await d.evaluate('this.querySelector("#scope").value="page"')
  const all=await send(),b=await stats(all.data);console.log('page',b)
  assert.equal(all.n,115);assert.ok(b[0]>=3000&&b[0]<=3072&&b[2]>1000&&b[3]>400000)
  assert.ok(!JSON.stringify(await worker.evaluate(()=>chrome.storage.local.get())).includes('iVBOR'))
  await t.evaluate(()=>{demo.getSvg=()=>{throw Error('failed')}})
  await d.click('#input');await t.keyboard.insertText('失败不提交');await d.click('#send')
  await d.waitFor('this.querySelector("#message").textContent.includes("高清图")')
  assert.equal(await worker.evaluate(()=>self.messages.length),4)
  assert.equal(await d.evaluate('this.querySelector("#input").value'),'失败不提交')
  await d.click('#visual');await d.click('#send')
  await d.waitFor('this.querySelectorAll(".answer").length===5')
  assert.equal(await worker.evaluate(()=>self.messages.at(-1).data),undefined)
  console.log('PASS opt-in, isolated selection, rich text, zoom, page, failure and opt-out')
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
