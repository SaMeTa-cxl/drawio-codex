'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),open=require('./browser.cjs'),panel=require('./shadow.cjs')
// Model responses are simulated. The optional uncompressed fixture stays in memory.
;(async()=>{
 const ctx=await open()
 try{
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker')
  await worker.evaluate(()=>{
   chrome.runtime.connectNative=()=>{
    let receive
    return {onMessage:{addListener(fn){receive=fn}},onDisconnect:{addListener(){}},disconnect(){},
     postMessage(m){
      if(m.type==='ping')return receive({ready:true,visualReview:true})
      if(m.visualReview)return receive({reply:'VISUAL_OK',changes:[]})
      if(m.type==='ask'){self.snapshot=m.cells;receive({reply:'测试',changes:self.patch})}
     }}
   }
  })
  const t=await ctx.newPage()
  await t.setViewportSize({width:1536,height:960})
  await t.goto('https://app.diagrams.net/?splash=0&ui=kennedy&local=1&lang=zh',{waitUntil:'domcontentloaded',timeout:45000})
  await t.waitForSelector('.geDiagramContainer');await t.bringToFront();await t.waitForTimeout(600)
  await t.locator('[data-local-codex]').click()
  const d=await panel(t)
  await d.waitFor('!!this.querySelector("#status.ok")&&!this.querySelector("#send").disabled')
  await ctx.setOffline(true)
  const fixture=process.env.EDGE_FIXTURE?fs.readFileSync(process.env.EDGE_FIXTURE,'utf8'):null
  await t.evaluate(xml=>{
   const ui=window.uiTest=document.querySelector('.geDiagramContainer')[Symbol.for('drawio.codex.editor.v1')].ui
   const g=window.graphTest=ui.editor.graph,p=g.getDefaultParent()
   if(xml){
    const root=mxUtils.parseXml(xml).querySelector('mxGraphModel')
    new mxCodec(root.ownerDocument).decode(root,g.model)
    // Give already-straight fixtures a bend in the in-memory test copy.
    const edge=g.model.getCell('assign')
    if(g.getCellStyle(edge).noEdgeStyle==1){
     const geo=edge.geometry.clone()
     geo.points=[new mxPoint(edge.source.geometry.x-40,edge.source.geometry.y+40)]
     g.model.setGeometry(edge,geo)
    }
   }else{
    const left=g.insertVertex(p,'agents','A',40,100,200,440)
    const middle=g.insertVertex(p,'planner','B',400,100,250,288)
    const right=g.insertVertex(p,'validation','C',810,100,200,440)
    const style='edgeStyle=orthogonalEdgeStyle;exitY=0.48;entryY=0.29;exitPerimeter=0;entryPerimeter=0;'
    g.insertEdge(p,'assign','first',middle,left,style+'exitX=0;entryX=1;dashed=1;')
    g.insertEdge(p,'plan','second',middle,right,style+'exitX=1;entryX=0;')
    for(const [id,node,x,side] of [['patch',left,400,1],['results',right,650,0]]){
     const e=g.insertEdge(p,id,id,node,null,'edgeStyle=orthogonalEdgeStyle;exitX='+side+';exitY=0.54;exitPerimeter=0;')
     const geo=e.geometry.clone();geo.targetPoint=new mxPoint(x,340);geo.points=[new mxPoint(x-20,345)];g.model.setGeometry(e,geo)
    }
   }
   window.ids=['assign','plan','patch','results']
   window.selectEdges=()=>g.setSelectionCells(ids.map(id=>g.model.getCell(id)))
   selectEdges();g.refresh()
  },fixture)
  const state=()=>t.evaluate(()=>ids.map(id=>{
   const c=graphTest.model.getCell(id),s=graphTest.view.getState(c)
   return {id,source:c.source?.id,target:c.target?.id,style:c.style,text:c.value,geo:JSON.stringify(c.geometry),
    points:s.absolutePoints.map(p=>[p.x,p.y])}
  }))
  const submit=async changes=>{
   await worker.evaluate(patch=>{self.patch=patch},changes)
   await d.click('#input');await t.keyboard.press('Control+a');await t.keyboard.insertText('调整连线');await d.click('#send')
   await d.waitFor('!!this.querySelector(".review")||!this.querySelector("#message").hidden')
   if(await d.evaluate('!this.querySelector("#message").hidden'))return
   assert.doesNotMatch(await d.evaluate('this.querySelector(".review").textContent'),/未知修改/)
   await d.click('.reviewActions .primary')
  }
  const done=async()=>d.waitFor('!this.querySelector(".review")&&!this.querySelector("#send").disabled')
  const before=await state()
  assert.ok(before[0].points.length>2)
  await submit(before.map(({id})=>({op:'route',id,mode:'auto'})));await done()
  const after=await state()
  const cells=await worker.evaluate(()=>self.snapshot)
  assert.ok(cells.find(c=>c.id==='patch').targetPoint)
  assert.ok(cells.find(c=>c.id==='assign').style.exitY)
  for(const [i,e] of after.entries()){
   assert.equal(e.points.length,2)
   assert.equal(e.points[0][1],e.points[1][1],JSON.stringify(e))
   assert.equal(e.text,before[i].text);assert.equal(e.source,before[i].source);assert.equal(e.target,before[i].target)
   assert.equal(e.style.match(/dashed=[01]/)?.[0],before[i].style.match(/dashed=[01]/)?.[0])
  }
  await t.evaluate(()=>uiTest.actions.get('undo').funct())
  assert.deepEqual(await state(),before)
  console.log('PASS horizontal alignment, detached ends, labels, dashed style and one undo',fixture?'(local fixture)':'')
  await t.evaluate(()=>{selectEdges();graphTest.addSelectionCell(graphTest.model.getCell('planner'))})
  await submit([{op:'endpoint',id:'patch',end:'target',node:'planner',x:0,y:.82},
   {op:'route',id:'patch',mode:'horizontal'},{op:'route',id:'plan',mode:'curved'},
   {op:'waypoints',id:'plan',points:[{x:720,y:90}]},{op:'edgeLabel',id:'plan',dx:8,dy:-4}])
  await done()
  const edited=await state()
  assert.equal(edited[2].target,'planner');assert.equal(edited[2].points[0][1],edited[2].points[1][1])
  assert.match(edited[1].style,/curved=1/)
  assert.equal(JSON.parse(edited[1].geo).points[0].x,720)
  assert.equal(JSON.parse(edited[1].geo).offset.x,(JSON.parse(before[1].geo).offset?.x||0)+8)
  console.log('PASS reconnect, routing, waypoints and label offsets')
  await t.evaluate(()=>{selectEdges()})
  await submit([{op:'edgeLabel',id:'assign',dx:10,dy:1},{op:'route',id:'plan',mode:'vertical'}])
  await d.waitFor('this.querySelector("#message").textContent.includes("公共区间")')
  assert.deepEqual(await state(),edited)
  await submit([{op:'endpoint',id:'assign',end:'target',node:'validation',x:0,y:.2}])
  await d.waitFor('this.querySelector("#message").textContent.includes("选区外")')
  assert.deepEqual(await state(),edited)
  console.log('PASS rollback and selection boundary')
  await t.evaluate(()=>{
   const g=graphTest,p=g.getDefaultParent()
   const a=g.insertVertex(p,'upper','A',80,120,110,80)
   const b=g.insertVertex(p,'lower','B',250,360,150,100)
   const e=g.insertEdge(p,'between','',a,b,'edgeStyle=orthogonalEdgeStyle;')
   g.setSelectionCells([a,b,e])
  })
  await submit([{op:'move',id:'lower',dx:-125,dy:0},{op:'route',id:'between',mode:'vertical'}])
  await done()
  const vertical=await t.evaluate(()=>graphTest.view.getState(graphTest.model.getCell('between')).absolutePoints.map(p=>p.x))
  assert.equal(vertical.length,2);assert.equal(vertical[0],vertical[1])
  await submit([{op:'endpoint',id:'between',end:'target',node:null,x:190,y:385},
   {op:'route',id:'between',mode:'orthogonal'},{op:'waypoints',id:'between',points:[]}])
  await done()
  assert.deepEqual(await t.evaluate(()=>{
   const e=graphTest.model.getCell('between')
   return [!!e.target,e.geometry.targetPoint.x,e.geometry.targetPoint.y,graphTest.getCellStyle(e).edgeStyle]
  }),[false,190,385,'orthogonalEdgeStyle'])
  console.log('PASS move then vertical alignment, detach and orthogonal routing')
  await d.close()
 }finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
