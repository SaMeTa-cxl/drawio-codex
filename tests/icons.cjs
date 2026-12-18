'use strict'
const assert=require('node:assert/strict'),open=require('./browser.cjs'),panel=require('./shadow.cjs')
;(async()=>{
 const c=await open()
 try{
  const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker')
  await worker.evaluate(()=>{
   chrome.runtime.connectNative=()=>{
    let receive
    return {onMessage:{addListener(fn){receive=fn}},onDisconnect:{addListener(){}},disconnect(){},
     postMessage(m){
      if(m.type==='ping')return receive({ready:true,imageInput:true,diagramImage:true,visualReview:true})
      if(m.visualReview)return receive({reply:'VISUAL_OK',changes:[]})
      if(m.type==='ask'){
       self.snapshot=m.cells;self.hasPhoto=!!m.images?.[0]?.startsWith('iVBOR')
       receive({reply:'测试',changes:self.nextPatch})
      }
     }}
   }
  })
  const t=await c.newPage()
  await t.setViewportSize({width:1440,height:930})
  await t.goto('https://app.diagrams.net/?splash=0&ui=kennedy&local=1&lang=zh',{waitUntil:'domcontentloaded',timeout:45000})
  await t.waitForSelector('.geDiagramContainer');await t.bringToFront();await t.waitForTimeout(600)
  await t.locator('[data-local-codex]').click()
  const d=await panel(t)
  await d.waitFor('!!this.querySelector("#status.ok") && !this.querySelector("#send").disabled')
  await t.evaluate(()=>{
   window.appTest=document.querySelector('.geDiagramContainer')[Symbol.for('drawio.codex.editor.v1')].ui
   window.gTest=appTest.editor.graph
   window.icons=()=>gTest.getChildVertices(gTest.getDefaultParent()).filter(v=>gTest.getCellStyle(v).shape==='image')
   gTest.clearSelection()
  })
  const submit=async(ops,fail=false)=>{
   await worker.evaluate(p=>{self.nextPatch=p},ops)
   await d.click('#input');await t.keyboard.press('Control+a');await t.keyboard.insertText('添加图标');await d.click('#send')
   await d.waitFor('!!this.querySelector(".review")||!this.querySelector("#message").hidden',24000)
   const problem=await d.evaluate('this.querySelector("#message").textContent')
   if(fail){assert.match(problem,/原图未改动/);return}
   assert.equal(problem,'')
   await d.click('.reviewActions .primary')
   await d.waitFor('!this.querySelector(".review")||!this.querySelector("#message").hidden',24000)
   const error=await d.evaluate('this.querySelector("#message").textContent')
   assert.equal(error,'')
  }
  const box=(n,asset)=>({op:'icon',id:'new'+n,x:70*n,y:110,width:50,height:50,asset,color:'#194E95'})
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#138870"/></svg>'
  const [picker]=await Promise.all([t.waitForEvent('filechooser'),d.click('#attach')])
  await picker.setFiles({name:'icon.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)})
  await d.waitFor('!!this.querySelector(".photo")')
  await submit([box(1,'lucide:cpu'),box(2,'attachment:1'),box(3,svg.replace('#138870','#ff5511'))])
  assert.ok(await worker.evaluate(()=>self.hasPhoto))
  const images=()=>t.evaluate(()=>icons().map(c=>gTest.getCellStyle(c).image))
  const styles=await images()
  assert.equal(styles.length,3)
  const decoded=styles.map(s=>Buffer.from(s.split(',')[1],'base64').toString())
  assert.match(decoded[0],/#194e95/i);assert.match(decoded[1],/#138870/);assert.match(decoded[2],/#ff5511/)
  assert.ok(await t.evaluate(async()=>{
   for(const cell of icons()){
    const href=gTest.view.getState(cell).shape.node.querySelector('image')?.href.baseVal
    if(!href?.startsWith('data:image/svg+xml;base64,'))return false
    const img=new Image();img.src=href;await img.decode()
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
    ctx.drawImage(img,0,0,48,48)
    if(!ctx.getImageData(0,0,48,48).data.some((v,i)=>i%4===3&&v>0))return false
   }
   return true
  }))
  await t.evaluate(()=>appTest.actions.get('undo').funct());assert.equal((await images()).length,0)
  await t.evaluate(()=>appTest.actions.get('redo').funct())
  console.log('PASS real Iconify download, SVG attachment, generated SVG, rendered pixels, undo/redo')
  await c.setOffline(true)
  const id=await t.evaluate(()=>{
   const xml=mxUtils.getXml(new mxCodec().encode(gTest.model))
   const doc=mxUtils.parseXml(xml)
   new mxCodec(doc).decode(doc.documentElement,gTest.model)
   gTest.refresh();gTest.setSelectionCell(icons()[0])
   return icons()[0].id
  })
  assert.deepEqual(await images(),styles)
  await submit([{op:'replaceIcon',id,asset:svg,color:'original'}])
  assert.equal((await images())[0],styles[1])
  assert.ok(!JSON.stringify(await worker.evaluate(()=>self.snapshot)).includes('data:image'))
  await submit([box(1,svg),box(2,svg.replace('<circle','<script/> <circle'))],true)
  await submit([box(1,'https://example.com/test.svg')],true)
  assert.equal((await images()).length,3)
  console.log('PASS offline XML round-trip, replace, reject scripts and arbitrary URLs, no partial batch')
  await d.close()
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
