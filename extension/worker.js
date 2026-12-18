'use strict';
const isEditor=url=>url?.startsWith('https://app.diagrams.net/');
const valid=s=>s.id===chrome.runtime.id&&s.frameId===0&&s.tab?.id&&isEditor(s.url);
// Never fetch an arbitrary model-provided URL or include the diagram as a referrer.
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(!valid(s)||m?.type!=='icon')return;
 const name=m.asset,color=m.color
 if(typeof name!=='string'||!/^[a-z0-9][a-z0-9-]{0,47}:[a-z0-9][a-z0-9-]{0,99}$/.test(name)||
    !/^(original|#[0-9a-f]{6})$/i.test(color)){reply({error:'图标名称或颜色无效。'});return}
 const url='https://api.iconify.design/'+name.replace(':','/')+'.svg'+(color==='original'?'':'?color='+encodeURIComponent(color))
 ;(async()=>{
  const res=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)})
  if(res.status===404)return {error:'未找到图标 '+name+'，请换一个图标名称。'}
  if(!res.ok||!res.headers.get('content-type')?.startsWith('image/svg+xml')||Number(res.headers.get('content-length'))>262144)throw Error()
  const svg=await res.text()
  if(svg.length>262144)throw Error()
  return {svg}
 })().then(reply,()=>reply({error:'无法下载图标 '+name+'，请检查网络或直接附上 SVG。'}))
 return true
})
chrome.action.onClicked.addListener(async tab=>{
 if(!isEditor(tab.url)){await chrome.tabs.create({url:'https://app.diagrams.net/'});return}
 try{
  await chrome.tabs.sendMessage(tab.id,{type:'toggle'},{frameId:0});
  await chrome.action.setBadgeText({tabId:tab.id,text:''});
 }catch{
  chrome.action.setBadgeText({tabId:tab.id,text:'刷新'});
  chrome.action.setTitle({tabId:tab.id,title:'请先保存并刷新绘图页面'});
 }
});
chrome.runtime.onConnect.addListener(port=>{
 if(port.name!=='codex-drawio'||!valid(port.sender)){port.disconnect();return}
 let native;
 function send(m){try{port.postMessage(m)}catch{}}
 send({backgroundReady:true});
 try{native=chrome.runtime.connectNative('local.drawio.codex')}
 catch{send({linkError:'无法启动本机连接。请检查本机连接注册。'});return}
 native.onMessage.addListener(send);
 native.onDisconnect.addListener(()=>{
  const reason=chrome.runtime.lastError?.message||'';
  const help=/not found|forbidden|not registered/i.test(reason)?
  '未找到本机连接或扩展未获授权。请打开 DrawioCodex-Setup.exe 修复连接，再重试。':
  '连接进程已退出。请用安装程序检查本机 Codex 后重试。';
  send({linkError:help});
 });
 port.onMessage.addListener(m=>{
  if(['ask','cancel','ping'].includes(m?.type)){
   try{native.postMessage(m)}catch{send({linkError:'本机连接中断，请点击重试。'})}
  }
 });
 port.onDisconnect.addListener(()=>{try{native.disconnect()}catch{}});
});
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(!valid(s)||m?.type!=='canvas'||!['document','read','preview','apply'].includes(m.action)||!['selection','page'].includes(m.scope))return;
 (async()=>{
  const tab=await chrome.tabs.get(s.tab.id);
  if(!tab.active||!isEditor(tab.url))throw Error('请回到原来的 draw.io 标签页。');
  const identity=tab.id+'|'+s.documentId;
  if((['preview','apply'].includes(m.action)&&(!m.identity||!m.instance))||(m.identity&&m.identity!==identity))throw Error('文件已切换，请重新发送。');
  const [res]=await chrome.scripting.executeScript({
   target:{tabId:tab.id,documentIds:[s.documentId]},world:'MAIN',func:drawioAction,
   // executeScript drops null object properties, including explicit endpoint detachment.
   args:[m.action,m.scope,m.revision||null,m.ops?JSON.stringify(m.ops):null,m.instance||null,m.allowEmpty===true,m.action==='read'&&m.visual===true]
  });
  if(!res?.result||res.documentId!==s.documentId)throw Error('绘图页已刷新，请重新发送。');
  return {...res.result,scope:m.scope,identity};
 })().then(reply,e=>reply({error:e.message}));
 return true;
});
// Serialize updates across tabs. Only completed turns are stored, never canvas snapshots.
let historyQueue=Promise.resolve();
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(!valid(s)||m?.type!=='fileHistory'||!['load','append','clear'].includes(m.action)||
    typeof m.key!=='string'||!m.key||m.key.length>4096)return;
 const task=historyQueue.then(async()=>{
  const {drawioFileHistory=[]}=await chrome.storage.local.get('drawioFileHistory');
  const entry=drawioFileHistory.find(f=>f.key===m.key),turns=entry?.turns||[];
  if(m.action==='load')return {turns};
  const next=drawioFileHistory.filter(f=>f.key!==m.key);
  if(m.action==='append'){
   const {question,reply,state}=m.turn;
   turns.push({question:question.slice(0,4000),reply:reply.slice(0,4000),state:state.slice(0,200)});
   next.unshift({key:m.key,turns:turns.slice(-5)});
  }
  await chrome.storage.local.set({drawioFileHistory:next.slice(0,32)});
  return {turns:next[0]?.key===m.key?next[0].turns:[]};
 });
 historyQueue=task.then(reply,()=>reply({error:'无法访问本地会话，请检查扩展存储空间。'}));
 return true;
});
// Draw the browser toolbar mark locally at each supported display density.
function toolbarIcon(size){
 const c=new OffscreenCanvas(size,size),g=c.getContext('2d');
 g.scale(size/32,size/32);g.fillStyle='#194e95';g.beginPath();g.roundRect(1,1,30,30,7);g.fill();
 g.strokeStyle='#fff';g.lineWidth=3;g.lineCap='round';g.lineJoin='round';
 g.beginPath();g.moveTo(8,10);g.lineTo(14,16);g.lineTo(8,22);g.moveTo(17,22);g.lineTo(24,22);g.stroke();
 return g.getImageData(0,0,size,size);
}
// Icon rendering must never block registration or the connection handshake.
chrome.runtime.onInstalled.addListener(()=>{
 try{chrome.action.setIcon({imageData:Object.fromEntries([16,20,24,32,40,48].map(s=>[s,toolbarIcon(s)]))}).catch(()=>{})}catch{}
});

// Keep the worker self-contained so a cold start needs no further script fetch.

// Serialized by chrome.scripting. Identity probes stop before any graph content is read.
function drawioAction(action,scope,expected,patchJson,expectedInstance,allowEmpty,visual){
 let scratch,container
 try{
  if(location.origin!=='https://app.diagrams.net'||window!==top)throw Error('请在 draw.io 网页编辑器中打开本地文件。')
  const host=[...document.querySelectorAll('.geDiagramContainer')].find(h=>h.clientWidth&&h.clientHeight)
  if(!host||!window.Graph||!window.mxUtils)throw Error('请先打开图表，等画布加载完成。')
  // draw.io keeps the editor in a closure. Observe the active view synchronously;
  // restore the prototype even when no graph can be identified.
  const proto=Graph.prototype,desc=Object.getOwnPropertyDescriptor(proto,'getView'),original=proto.getView
  const slot=Symbol.for('drawio.codex.editor.v1')
  const cache=host[slot]||(host[slot]={files:new WeakMap()})
  let graph=cache.ui?.editor?.graph
  if(!graph||graph.container!==host)try{
   proto.getView=function(...args){if(this.container===host)graph=this;return original.apply(this,args)}
   const box=host.getBoundingClientRect()
   for(const el of [host,host.querySelector('svg'),host.querySelector('svg g')]){
    if(graph)break
    for(const kind of ['pointermove','mousemove']){
     if(graph)break
     const Ev=kind==='pointermove'?PointerEvent:MouseEvent
     el?.dispatchEvent(new Ev(kind,{bubbles:true,clientX:box.left+60,clientY:box.top+60,pointerType:'mouse'}))
    }
   }
  }finally{if(desc)Object.defineProperty(proto,'getView',desc);else delete proto.getView}
  if(!graph)throw Error('没有识别到画布。请关闭弹窗，点击画布后重试。')
  // Ask the editor for its file object. Never infer local file identity from a tab URL.
  if(!cache.ui||cache.ui.editor?.graph!==graph){
   const proto=window.EditorUi?.prototype,original=proto?.getCurrentFile
   if(!original)throw Error('无法识别当前绘图文件，请刷新页面。')
   const descriptor=Object.getOwnPropertyDescriptor(proto,'getCurrentFile')
   try{
    proto.getCurrentFile=function(...args){
     if(this.editor?.graph===graph)cache.ui=this
     return original.apply(this,args)
    }
    graph.getGlobalVariable('filename')
   }finally{if(descriptor)Object.defineProperty(proto,'getCurrentFile',descriptor);else delete proto.getCurrentFile}
  }
  const ui=cache.ui,file=ui?.getCurrentFile()
  if(action==='document'&&ui&&!file)return {file:null}
  if(!file||ui.editor?.graph!==graph)throw Error('请先打开绘图文件。')
  const name=String(file.getTitle?.()||'未命名绘图').slice(0,512)
  const mode=file.getMode?.(),handle=file.fileHandle||null
  let binding=cache.files.get(file)
  if(!binding||binding.handle!==handle||binding.name!==name||binding.mode!==mode){
   const pageId=ui.pages?.[0]?.getId?.()||ui.currentPage?.getId?.()
   const device=!!handle||mode===window.App?.MODE_DEVICE
   const remoteId=!device&&mode?file.getId?.():null
   // Local paths never leave the operating system. Page IDs survive ordinary edits.
   let key=null
   if(device&&pageId)key=['device',name,String(pageId)]
   else if(mode&&mode===window.App?.MODE_BROWSER)key=['browser',name]
   else if(mode&&remoteId)key=[String(mode),String(remoteId)]
   const instance=crypto.randomUUID()
   const promotedFrom=binding&&!binding.key&&key?binding.instance:null
   binding={instance,handle,name,mode,promotedFrom,key:key?JSON.stringify(key):null}
   cache.files.set(file,binding)
  }
  const {key,instance}=binding
  if(expectedInstance&&instance!==expectedInstance)throw Error('绘图文件已切换，请返回原文件或重新发送。')
  if(action==='document')return {file:{key,instance,name,promotedFrom:binding.promotedFrom}}
  if(graph.isEditing())throw Error('请先结束画布上的文字编辑。')
  let model=graph.getModel(),sel=graph.getSelectionCells()
  const page=scope==='page'
  const validCell=c=>c&&(model.isVertex(c)||model.isEdge(c))
  const items=new Map()
  function collect(c){
   if(!c||items.has(String(c.id)))return
   if(validCell(c))items.set(String(c.id),c)
   if(items.size>1200)throw Error('图形数量超过 1200，请缩小选区。')
   for(let j=0;j<model.getChildCount(c);j++)collect(model.getChildAt(c,j))
  }
  if(page)collect(model.getRoot());else sel.forEach(collect)
  if(!page&&!items.size&&!allowEmpty)throw Error('请在画布上选中图形，或把范围切换为“当前页”。')
  if(action==='count')return {count:items.size}
  const allowed={fillColor:'填充色',fontColor:'文字颜色',strokeColor:'描边色',swimlaneFillColor:'泳道底色',fontSize:'字号',fontStyle:'字形',strokeWidth:'线宽',dashed:'虚线',rounded:'圆角',align:'对齐'}
  function label(c){
   const v=String(graph.convertValueToString(c)??'')
   if(!graph.isHtmlLabel(c))return v
   const temp=document.createElement('template')
   temp.innerHTML=v.replace(/<br\s*\/?>|<\/div>/gi,'\n')
   return temp.content.textContent.trim()
  }
  const edgeKeys=['edgeStyle','noEdgeStyle','curved','exitX','exitY','entryX','entryY','exitDx','exitDy','entryDx','entryDy','exitPerimeter','entryPerimeter']
  const point=p=>p?{x:p.x,y:p.y}:undefined
  function snapshot(aliases=new Map()){
   const ref=c=>aliases.get(c)||c?.id
   const cells=[...items.values()].map(c=>{
    const style=graph.getCellStyle(c),geo=model.getGeometry(c)||{}
    const shape=typeof style.shape==='string'?style.shape:''
    const props=Object.fromEntries(Object.keys(allowed).filter(k=>style[k]!=null&&['number','string'].includes(typeof style[k])).map(k=>[k,String(style[k]).slice(0,60)]))
    const cell={id:ref(c),type:model.isEdge(c)?'edge':'node',shape,text:label(c).slice(0,1500),parent:ref(c.parent),source:ref(c.source),target:ref(c.target),x:geo.x,y:geo.y,width:geo.width,height:geo.height,relative:!!geo.relative,style:props}
    if(shape==='image'&&style.codexIcon)cell.icon=String(style.codexIcon).slice(0,150)
    if(model.isEdge(c)){
     for(const k of edgeKeys)if(['number','string'].includes(typeof style[k]))props[k]=String(style[k]).slice(0,60)
     Object.assign(cell,{sourcePoint:point(geo.sourcePoint),targetPoint:point(geo.targetPoint),points:geo.points?.map(point),labelOffset:point(geo.offset)})
    }
    return cell
   })
   if(JSON.stringify(cells).length>165000)throw Error('图表内容过多，请只选择要修改的模块。')
   return cells
  }
  // The revision stays within the browser. No unrelated page content is sent to the host.
  const revision=JSON.stringify([instance,ui.currentPage?.getId?.(),graph.getDefaultParent()?.id,[...items].map(([id,c])=>[id,c.style,graph.convertValueToString(c),c.geometry,c.parent?.id,c.source?.id,c.target?.id])])
  function renderScope(){
   try{
    // Use draw.io's vector painter, not the viewport. Exclude even overlapping
    // unselected shapes and page backgrounds from selection-only requests.
    const bounds=page?graph.getGraphBounds():graph.getBoundingBox(sel)
    if(!bounds||!graph.view.scale)throw Error()
    const longest=Math.max(bounds.width,bounds.height)/graph.view.scale
    const scale=Math.min(3,3040/Math.max(1,longest))
    const exporter=graph.createSvgImageExport(),draw=exporter.drawCellState
    let painted=0
    exporter.drawCellState=function(state){
     if(items.get(String(state.cell.id))!==state.cell)return
     painted++
     return draw.apply(this,arguments)
    }
    // Keep the live graph and its selection untouched during export.
    const source=page?graph:Object.create(graph,{backgroundImage:{value:null}})
    const bg=page&&/^#[0-9a-f]{6}$/i.test(graph.background)?graph.background:'#ffffff'
    const svg=source.getSvg(bg,scale,14,false,null,page,true,exporter,null,false,false,'light')
    if(!painted||!svg)throw Error()
    // The isolated script rasterizes this document as an inert image. Never
    // fetch external resources, follow links, or forward XML to the native host.
    svg.querySelectorAll('script,iframe,object,embed,metadata').forEach(el=>el.remove())
    for(const el of svg.querySelectorAll('image,img')){
     const src=el.getAttribute('href')||el.getAttribute('xlink:href')||el.getAttribute('src')
     if(src&&!src.startsWith('data:image/')&&!src.startsWith('#'))throw Error()
    }
    for(const el of svg.querySelectorAll('a')){el.removeAttribute('href');el.removeAttributeNS('http://www.w3.org/1999/xlink','href')}
    const xml=new XMLSerializer().serializeToString(svg)
    if(xml.length>12000000)throw Error()
    return xml
   }catch{throw Error('无法生成高清图预览，请缩小范围或将外链图片嵌入图表后重试。')}
  }
  if(action==='read')return {cells:snapshot(),revision,instance,visualSvg:visual&&items.size?renderScope():undefined}
  const patch=patchJson&&JSON.parse(patchJson)
  if(!['apply','preview'].includes(action)||!Array.isArray(patch)||!patch.length)throw Error('没有可应用的修改。')
  if(expected!==revision)throw Error('画布或选区已经变化。请恢复原选区或重新发送要求。')
  if(!graph.isEnabled())throw Error('当前图表不可编辑。')
  if(action==='preview'){
   // An isolated graph keeps draft edits out of undo, autosave and live selection.
   const layer=graph.getDefaultParent()?.id
   const xml=new mxCodec().encode(model)
   const copy=new mxCodec(xml.ownerDocument).decode(xml)
   if(!copy||copy===model||copy.getRoot()===model.getRoot())throw Error('无法准备独立画布。')
   container=document.createElement('div')
   container.style.cssText='position:fixed;left:-100000px;top:0;width:1600px;height:1000px;visibility:hidden;pointer-events:none;overflow:hidden'
   document.body.append(container)
   scratch=new Graph(null,copy,null,graph.getStylesheet())
   scratch.background=graph.background
   scratch.defaultParent=copy.getCell(layer)
   const image=scratch.getImage
   scratch.getImage=function(state){
    const src=image.call(this,state)
    return !src||src.startsWith('data:image/')?src:null
   }
   scratch.init(container)
   graph=scratch;model=copy
   for(const id of items.keys()){
    const clone=model.getCell(id)
    if(!clone)throw Error('预览图形缺失，请重新发送。')
    const src=graph.getCellStyle(clone).image
    if(src&&!String(src).startsWith('data:image/'))throw Error('请将外链图片嵌入图表后重试。')
    items.set(id,clone)
   }
  }
  const known=new Map(items),inserted=new Set(),removed=new Set(),jobs=[]
  class EditError extends Error {}
  function check(condition,msg){if(!condition)throw new EditError(msg||'部分修改无法安全执行，未应用。请简化要求。')}
  function text(s){check(typeof s==='string'&&s.length<5000&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s));return s}
  function coord(v){check(Number.isFinite(v)&&Math.abs(v)<=100000);return v}
  function size(v){check(coord(v)>=1&&v<=30000);return v}
  function get(id){
   const c=known.get(id)
   check(c&&!removed.has(c),'建议引用了选区外或不存在的图形，请重新生成。')
   check(inserted.has(c)||!graph.isCellLocked(c),'选区内有锁定的图形，请先解锁。')
   return c
  }
  function register(id,c){
   check(typeof id==='string'&&/^new[\w-]{1,40}$/.test(id)&&!known.has(id)&&!model.getCell(id),'新增图形编号冲突，请重新生成。')
   known.set(id,c);inserted.add(c)
  }
  // Use live model geometry: earlier jobs in this transaction may have moved a
  // group, while the view still contains coordinates from before the edit.
  function origin(cell){
   const g=cell?.geometry
   if(!g)return {x:0,y:0}
   const p=origin(cell.parent),parent=cell.parent?.geometry
   if(g.relative&&parent)return {x:p.x+g.x*parent.width+(g.offset?.x||0),y:p.y+g.y*parent.height+(g.offset?.y||0)}
   return {x:p.x+g.x,y:p.y+g.y}
  }
  function edgeStyle(c,values){
   let style=c.style||''
   for(const [key,value] of Object.entries(values))style=mxUtils.setStyle(style,key,value==null?null:String(value))
   model.setStyle(c,style)
  }
  function anchor(c,g,source,node,x,y){
   const key=source?'exit':'entry'
   edgeStyle(c,{[key+'X']:node?x:null,[key+'Y']:node?y:null,[key+'Perimeter']:node?0:null,
    [key+'Dx']:null,[key+'Dy']:null,[source?'sourcePort':'targetPort']:null})
   g.setTerminalPoint(node?null:new mxPoint(x,y),source)
  }
  function alignEdge(c,g,mode){
   const base=origin(c.parent),style=graph.getCellStyle(c)
   function end(source){
    const node=model.getTerminal(c,source),key=source?'exit':'entry'
    if(!node){
     const p=g.getTerminalPoint(source)
     check(p,'连线缺少端点，请先指定连接位置。')
     return {x:p.x,y:p.y,cx:p.x,cy:p.y,w:0,h:0}
    }
    const pos=origin(node),w=node.geometry?.width,h=node.geometry?.height
    const x=pos.x-base.x,y=pos.y-base.y
    if(!w||!h||!node.vertex||+graph.getCellStyle(node).rotation||style[source?'sourcePort':'targetPort'])return null
    return {node,x,y,w,h,cx:x+w*Number(style[key+'X']??.5),cy:y+h*Number(style[key+'Y']??.5)}
   }
   const a=end(true),b=end(false)
   check(!c.source||c.source!==c.target,'自环连线不能直接拉直。')
   if(!a||!b){
    check(mode==='auto','此连线无法自动调整锚点，请指定端点或使用直连。')
    return
   }
   check([a.cx,a.cy,b.cx,b.cy].every(Number.isFinite),'连线的锚点坐标无效，请先重新指定端点。')
   const across=a.x+a.w<=b.x||b.x+b.w<=a.x
   const down=a.y+a.h<=b.y||b.y+b.h<=a.y
   const preferHorizontal=across===down?Math.abs(b.cx-a.cx)>=Math.abs(b.cy-a.cy):across
   const horizontal=mode==='horizontal'||(mode==='auto'&&preferHorizontal)
   const axis=horizontal?'y':'x',span=horizontal?'h':'w',center=horizontal?'cy':'cx'
   const fixed=[a,b].filter(p=>p.node)
   const lo=Math.max(...fixed.map(p=>p[axis])),hi=Math.min(...fixed.map(p=>p[axis]+p[span]))
   if(lo>hi){
    check(mode==='auto','两个模块没有可对齐的公共区间，请先移动模块或改用直连。')
    return
   }
   const level=Math.max(lo,Math.min(hi,(a[center]+b[center])/2))
   for(const [p,q] of [[a,b],[b,a]]){
    let x=p.x,y=p.y
    if(p.node){
     x=horizontal?Number(q.cx>p.x+p.w/2):(level-p.x)/p.w
     y=horizontal?(level-p.y)/p.h:Number(q.cy>p.y+p.h/2)
    }else if(horizontal)y=level
    else x=level
    anchor(c,g,p===a,p.node,x,y)
   }
  }
  const bindings=[]
  function editEdge(c,op){
   check(model.isEdge(c)&&c.geometry,'请选择可编辑的连线。')
   let run
   if(op.op==='route'){
    const mode=op.mode
    check(['auto','horizontal','vertical','straight','orthogonal','curved'].includes(mode))
    run=g=>{
     if(['auto','horizontal','vertical'].includes(mode))alignEdge(c,g,mode)
     if(mode!=='orthogonal'&&mode!=='curved')g.points=null
     const orthogonal=mode==='orthogonal'
     edgeStyle(c,{edgeStyle:orthogonal?'orthogonalEdgeStyle':'none',noEdgeStyle:orthogonal?0:1,curved:mode==='curved'?1:0})
    }
   }else if(op.op==='endpoint'){
    check(['source','target'].includes(op.end))
    const source=op.end==='source',node=op.node===null?null:get(op.node)
    const x=coord(op.x),y=coord(op.y)
    if(node){
     check(node.vertex&&!model.isAncestor(c,node)&&x>=0&&x<=1&&y>=0&&y<=1&&graph.isCellConnectable(node),'请选择可连接的图形和图形内的锚点。')
     bindings.push(node)
    }
    run=()=>{
     const old=model.getTerminal(c,source)
     if(old!==node){
      check(!old||graph.isCellDisconnectable(c,old,source),'该端点禁止断开。')
      check(node||graph.allowDanglingEdges,'当前画布不允许自由端点。')
      check(!node||node!==model.getTerminal(c,!source),'不能把连线的两端接到同一图形。')
      model.setTerminal(c,node,source)
     }
     // Changing the terminal may also reparent the edge and translate its geometry.
     const g=model.getGeometry(c).clone()
     anchor(c,g,source,node,x,y)
     return g
    }
   }else if(op.op==='waypoints'){
    check(Array.isArray(op.points)&&op.points.length<=256,'每条连线最多支持 256 个折点。')
    const points=op.points.map(p=>new mxPoint(coord(p.x),coord(p.y)))
    run=g=>{g.points=points.length?points:null}
   }else{
    const dx=coord(op.dx),dy=coord(op.dy)
    run=g=>{g.offset=new mxPoint(coord((g.offset?.x||0)+dx),coord((g.offset?.y||0)+dy))}
   }
   jobs.push(()=>{const g=model.getGeometry(c).clone();model.setGeometry(c,run(g)||g)})
  }
  const parent=graph.getDefaultParent()
  for(const op of patch){
   const id=op.id
   if(op.op==='icon'||op.op==='replaceIcon'){
    check(typeof op.data==='string'&&op.data.length<2200000&&/^data:image\/(?:svg\+xml|png|jpeg),[A-Za-z0-9+/]+=*$/u.test(op.data),'图标内容无效，请重新导入。')
    const name=/^[a-z0-9-]+:[a-z0-9-]+$/.test(op.asset)?op.asset:'embedded'
    if(op.op==='icon'){
     check(parent&&!graph.isCellLocked(parent),'当前图层已锁定。')
     const c=graph.createVertex(parent,null,'',coord(op.x),coord(op.y),size(op.width),size(op.height),
      'shape=image;html=0;imageAspect=1;verticalLabelPosition=bottom;verticalAlign=top;codexIcon='+name+';image='+op.data+';')
     register(id,c);jobs.push(()=>graph.addCell(c,parent))
    }else{
     const c=get(id)
     check(c.vertex&&graph.getCellStyle(c).shape==='image','请选择图片或图标进行替换。')
     jobs.push(()=>{graph.setCellStyles('image',op.data,[c]);graph.setCellStyles('codexIcon',name,[c])})
    }
    continue
   }
   if(op.op==='add'||op.op==='connect'){
    check(parent&&!graph.isCellLocked(parent),'当前图层已锁定。')
    const v=text(op.text)
    if(op.op==='add'){
     const shape={round:'rounded=1;',rect:'rounded=0;',diamond:'rhombus;',ellipse:'ellipse;',text:'text;strokeColor=none;fillColor=none;'}
     check(Object.hasOwn(shape,op.shape))
     const c=graph.createVertex(parent,null,v,coord(op.x),coord(op.y),size(op.width),size(op.height),shape[op.shape]+'html=0;whiteSpace=wrap;fontSize=18;fontFamily=Microsoft YaHei;'+(op.shape==='text'?'':'fillColor=#eef5ff;strokeColor=#1b539a;'))
     register(id,c);jobs.push(()=>graph.addCell(c,parent))
    }else{
     const s=get(op.source),t=get(op.target);check(s.vertex&&t.vertex&&s!==t)
     const c=graph.createEdge(parent,null,v,s,t,'edgeStyle=orthogonalEdgeStyle;endArrow=block;html=0;strokeWidth=2;fontSize=16;')
     register(id,c);jobs.push(()=>graph.addEdge(c,parent,s,t))
    }
    continue
   }
   const c=get(id)
   if(op.op==='rename'){
    const v=text(op.text);check(inserted.has(c)||graph.isCellEditable(c),'有图形禁止改名。')
    jobs.push(()=>graph.cellLabelChanged(c,graph.isHtmlLabel(c)?mxUtils.htmlEntities(v).replaceAll('\n','<br>'):v,false))
   }else if(op.op==='move'||op.op==='resize'){
    check(c.vertex&&c.geometry,'仅支持移动或缩放图形。')
    const move=op.op==='move'
    if(move){coord(op.dx);coord(op.dy);check(!c.geometry.relative&&graph.isCellMovable(c),'请移动外层模块，不要移动固定锚点。')}
    else{size(op.width);size(op.height);check(graph.isCellResizable(c),'图形不可缩放。')}
    jobs.push(()=>{const g=model.getGeometry(c).clone();if(move){g.x+=op.dx;g.y+=op.dy}else{g.width=op.width;g.height=op.height}model.setGeometry(c,g)})
   }else if(['route','endpoint','waypoints','edgeLabel'].includes(op.op)){
    editEdge(c,op)
   }else if(op.op==='style'){
    const k=op.key,v=text(op.value);check(Object.hasOwn(allowed,k))
    check(k.endsWith('Color')?/^(#[0-9a-f]{6}|none)$/i.test(v):k==='align'?/^(left|center|right)$/.test(v):k==='fontStyle'?/^[0-9]$/.test(v):k==='fontSize'?/^\d{1,3}$/.test(v)&&+v>=6&&+v<=160:k==='strokeWidth'?/^\d{1,2}(\.\d{1,2})?$/.test(v)&&+v<=25:/^[01]$/.test(v))
    jobs.push(()=>graph.setCellStyles(k,v,[c]))
   }else if(op.op==='remove'){
    check(graph.isCellDeletable(c)&&!inserted.has(c))
    const tree=graph.getDescendants?graph.getDescendants(c):model.getDescendants(c)
    for(const d of tree){check(items.has(String(d.id))&&!graph.isCellLocked(d));removed.add(d)}
    jobs.push(()=>model.remove(c))
   }else throw Error('不支持这项修改。')
  }
  for(const c of removed)for(let i=0;i<model.getEdgeCount(c);i++)check(removed.has(model.getEdgeAt(c,i)),'删除将影响其他连线。请同时选中相关连线并明确要求删除。')
  for(const op of patch)if(op.op==='connect')check(!removed.has(known.get(op.source))&&!removed.has(known.get(op.target)))
  for(const node of bindings)check(!removed.has(node),'不能将连线绑定到待删除的图形。')
  check(!model.updateLevel,'请先完成画布上的其他操作。')
  model.beginUpdate()
  const changes=model.currentEdit.changes,start=changes.length
  try{jobs.forEach(job=>job())}
  catch(e){
   for(let i=changes.length-1;i>=start;i--)changes[i].execute()
   changes.length=start
   throw Error((e instanceof EditError?e.message:'编辑失败。')+'已回退本批修改。')
  }
  finally{model.endUpdate()}
  graph.refresh()
  if(action==='preview'){
   const aliases=new Map()
   items.clear()
   for(const [id,c] of known){
    if(removed.has(c)||!model.contains(c))continue
    aliases.set(c,id);items.set(String(c.id),c)
   }
   sel=[...items.values()]
   if(!page)graph.setSelectionCells(sel)
   const visualSvg=items.size?renderScope():'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="white"/></svg>'
   return {cells:snapshot(aliases),visualSvg}
  }
  return {applied:jobs.length}
 }catch(e){return {error:e.message||'无法访问当前画布。'}}
 finally{try{scratch?.destroy()}finally{container?.remove()}}
}
