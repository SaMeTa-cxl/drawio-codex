'use strict';
// Keep the original dock layout as the anchor. Offsets belong to this tab only.
function bindPanelDrag(root){
 const header=root.querySelector('header'),host=root.host
 const surface=header.parentElement,fold=root.getElementById('foldDock'),feed=root.getElementById('feed')
 const defaults={width:host.style.width,height:host.style.height,boxSizing:host.style.boxSizing}
 const sizeKey='panelSize',minWidth=350,minHeight=460
 let drag=null,position=null,size=null,touched=false
 let folded=false,followFeed=false
 function setFolded(value){
  if(value===folded)return
  if(value)followFeed=feed.scrollHeight-feed.scrollTop-feed.clientHeight<3
  folded=value
  // Cap the visible height without overwriting the stored expanded dimensions.
  host.style.maxHeight=folded?'48px':''
  surface.classList.toggle('folded',folded)
  fold.setAttribute('aria-expanded',String(!folded))
  fold.title=folded?'展开面板':'折叠面板'
  fold.setAttribute('aria-label',fold.title)
  fit()
  if(!folded&&followFeed)feed.scrollTop=feed.scrollHeight
 }
 fold.onclick=()=>setFolded(!folded)
 function place(x,y){
  const box=host.getBoundingClientRect()
  if(!box.width)return
  const clamp=(v,max)=>Math.round(Math.max(8,Math.min(max-8,v)))
  const left=clamp(x,innerWidth-box.width),top=clamp(y,innerHeight-box.height)
  const dx=left-box.left+(position?.dx||0),dy=top-box.top+(position?.dy||0)
  position={left,top,dx,dy}
  host.style.transform='translate('+dx+'px,'+dy+'px)'
 }
 function reset(){
  setFolded(false)
  touched=true;position=size=null
  Object.assign(host.style,defaults);host.style.removeProperty('transform')
  chrome.storage.local.remove(sizeKey).catch(()=>{})
 }
 function fit(left=position?.left,top=position?.top){
  if(size){
   host.style.boxSizing='border-box'
   host.style.width=Math.min(size.width,innerWidth-16)+'px'
   host.style.height=Math.min(size.height,innerHeight-16)+'px'
   if(left==null){
    const box=host.getBoundingClientRect()
    left=box.left;top=box.top
   }
  }
  if(left!=null)place(left,top)
 }
 chrome.storage.local.get(sizeKey).then(data=>{
  const saved=data[sizeKey]
  if(touched||!Number.isFinite(saved?.width)||!Number.isFinite(saved.height))return
  size={width:Math.max(minWidth,saved.width),height:Math.max(minHeight,saved.height)}
  fit()
 }).catch(()=>{})
 function resize(box,edge,dx,dy){
  const west=edge.includes('w'),north=edge.includes('n')
  let {width,height}=box
  if(west||edge.includes('e'))width=Math.min((west?box.right:innerWidth-box.left)-8,Math.max(minWidth,width+(west?-dx:dx)))
  if(north||edge.includes('s'))height=Math.min((north?box.bottom:innerHeight-box.top)-8,Math.max(minHeight,height+(north?-dy:dy)))
  size={width,height}
  fit(west?box.right-width:box.left,north?box.bottom-height:box.top)
 }
 function saveSize(){chrome.storage.local.set({[sizeKey]:size}).catch(()=>{})}
 function bindHandle(handle,edge){
  handle.addEventListener('pointerdown',e=>{
   if(drag||!e.isTrusted||!e.isPrimary||e.button!==0||e.target.closest('button'))return
   touched=true
   handle.setPointerCapture(e.pointerId)
   drag={id:e.pointerId,x:e.clientX,y:e.clientY,box:host.getBoundingClientRect()}
   handle.classList.add('dragging')
  })
  handle.addEventListener('pointermove',e=>{
   if(drag?.id!==e.pointerId)return
   e.stopPropagation()
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y
   if(edge)resize(drag.box,edge,dx,dy)
   else place(drag.box.left+dx,drag.box.top+dy)
  })
  function release(e){
   if(drag?.id!==e.pointerId)return
   drag=null;handle.classList.remove('dragging')
   if(edge&&size)saveSize()
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(type,release)
 }
 bindHandle(header,'')
 for(const edge of ['n','s','w','e','nw','ne','sw','se']){
  const handle=document.createElement('div')
  handle.className='resize';handle.dataset.edge=edge
  handle.title='拖动调整面板大小'
  root.append(handle);bindHandle(handle,edge)
 }
 header.addEventListener('dblclick',e=>{if(!e.target.closest('button'))reset()})
 header.addEventListener('keydown',e=>{
  if(e.target!==header||e.ctrlKey||e.metaKey)return
  const step=e.shiftKey?64:16,box=host.getBoundingClientRect()
  if(e.altKey){
   const edge={ArrowLeft:'w',ArrowRight:'w',ArrowUp:'n',ArrowDown:'n'}[e.key]
   if(!edge)return
   if(folded){e.preventDefault();return}
   touched=true
   const delta=['ArrowLeft','ArrowUp'].includes(e.key)?-step:step
   resize(box,edge,delta,delta);saveSize()
  }
  else if(e.key==='Home')reset()
  else if(e.key==='ArrowLeft')place(box.left-step,box.top)
  else if(e.key==='ArrowRight')place(box.left+step,box.top)
  else if(e.key==='ArrowUp')place(box.left,box.top-step)
  else if(e.key==='ArrowDown')place(box.left,box.top+step)
  else return
  e.preventDefault()
 })
 window.addEventListener('resize',()=>fit())
 return ()=>{if(folded)setFolded(false);else fit()}
}
// Rebuild static vectors in a detached XML document. Never insert raw markup.
function staticIconSvg(source,color='original'){
 const fail=()=>{throw Error('请使用不含脚本、外链或嵌入图片的静态 SVG，或改用 PNG。')}
 if(typeof source!=='string'||source.length>262144||/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source))fail()
 const root=new DOMParser().parseFromString(source,'image/svg+xml').documentElement
 if(root.localName!=='svg'||root.querySelector('parsererror')||root.querySelectorAll('*').length>4000)fail()
 const ns='http://www.w3.org/2000/svg',doc=document.implementation.createDocument(ns,'svg')
 const tags=new Set('svg g defs linearGradient radialGradient stop clipPath mask path rect circle ellipse line polyline polygon text tspan'.split(' '))
 const attrs=new Set('viewBox preserveAspectRatio d x y dx dy x1 y1 x2 y2 cx cy r rx ry fx fy width height points transform opacity fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linejoin stroke-linecap stroke-dasharray stroke-dashoffset stroke-miterlimit clip-path clip-rule mask id gradientUnits gradientTransform offset stop-color stop-opacity font-size font-family font-weight text-anchor dominant-baseline'.split(' '))
 function copy(src,dst,depth){
  if(depth>40||!tags.has(src.localName))fail()
  function set(key,value){
   if(!attrs.has(key))return
   if(/[\\<>]|\/\*|@import/i.test(value)||(/url\s*\(/i.test(value)&&!/^url\(#[\w.-]+\)$/.test(value)))fail()
   dst.setAttribute(key,value.replace(/currentColor/gi,color==='original'?'#172b45':color))
  }
  for(const a of src.attributes){
   if(/^on/i.test(a.name)||a.localName==='href')fail()
   if(a.name==='style'){
    for(const rule of a.value.split(';')){
     const i=rule.indexOf(':')
     if(i>0)set(rule.slice(0,i).trim(),rule.slice(i+1).trim())
    }
   }else set(a.name,a.value)
  }
  for(const n of src.childNodes){
   if(n.nodeType===3&&['text','tspan'].includes(src.localName))dst.append(doc.createTextNode(n.data))
   if(n.nodeType!==1||['title','desc','metadata'].includes(n.localName))continue
   const child=doc.createElementNS(ns,n.localName)
   copy(n,child,depth+1);dst.append(child)
  }
 }
 const svg=doc.documentElement
 copy(root,svg,0)
 if(!svg.hasAttribute('viewBox'))svg.setAttribute('viewBox','0 0 '+parseFloat(svg.getAttribute('width'))+' '+parseFloat(svg.getAttribute('height')))
 const v=svg.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number)
 if(v.length!==4||!v.every(Number.isFinite)||v[2]<=0||v[3]<=0||!svg.querySelector('path,rect,circle,ellipse,line,polyline,polygon,text'))fail()
 const scale=1024/Math.max(v[2],v[3])
 svg.setAttribute('width',Math.max(1,Math.round(v[2]*scale)))
 svg.setAttribute('height',Math.max(1,Math.round(v[3]*scale)))
 const bytes=new TextEncoder().encode(new XMLSerializer().serializeToString(doc))
 let binary=''
 for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return 'data:image/svg+xml,'+btoa(binary)
}
function iconTitle(asset){
 if(typeof asset!=='string')return '图标'
 if(asset.startsWith('attachment:'))return '附件 '+asset.slice(11)
 return asset.trim().startsWith('<')?'自绘 SVG':asset.slice(0,150)
}
async function prepareIcons(ops,refs){
 const cache=new Map()
 async function load(asset,color){
  if(typeof asset!=='string'||!/^(original|#[0-9a-fA-F]{6})$/.test(color))throw Error('图标格式无效。')
  if(/^attachment:[1-4]$/.test(asset)){
   const ref=refs?.[Number(asset.slice(11))-1]
   if(!ref)throw Error('找不到指定的图片，请重新附上图片。')
   return ref
  }
  if(asset.trim().startsWith('<'))return staticIconSvg(asset,color)
  const result=await chrome.runtime.sendMessage({type:'icon',asset,color})
  if(!result?.svg)throw Error(result?.error||'图标获取失败。')
  return staticIconSvg(result.svg,color)
 }
 const prepared=[]
 let total=0
 for(const op of ops){
  if(!['icon','replaceIcon'].includes(op.op)){prepared.push(op);continue}
  const key=op.color+'|'+op.asset
  if(!cache.has(key))cache.set(key,await load(op.asset,op.color))
  const data=cache.get(key)
  total+=data.length
  if(total>10000000)throw Error('图标总大小过大，请分批添加。')
  prepared.push({...op,asset:op.asset.startsWith('attachment:')?'embedded':op.asset,data})
 }
 return prepared
}
// Only pixels are sent for visual context. Keep sanitized vectors locally for insertion.
async function prepareReference(file){
 const vector=file.type==='image/svg+xml'||/\.svg$/i.test(file.name)
 if(!vector&&!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('请选择 SVG、PNG、JPG 或 WebP 图片。')
 if(file.size>20*1024*1024)throw Error('单张图片请控制在 20 MB 以内。')
 let bitmap,svg
 if(vector){
  if(file.size>262144)throw Error('请使用 256 KB 以内的 SVG 图标。')
  svg=staticIconSvg(await file.text())
  bitmap=new Image();bitmap.src=svg.replace('svg+xml,','svg+xml;base64,')
  await bitmap.decode().catch(()=>{throw Error('无法读取 SVG，请检查图片内容。')})
 }else bitmap=await createImageBitmap(file).catch(()=>{throw Error('无法读取图片，请换一张重试。')})
 try{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  const thumb=document.createElement('canvas')
  const ratio=Math.min(1,2048/Math.max(bitmap.width,bitmap.height))
  canvas.width=Math.max(1,Math.round(bitmap.width*ratio))
  canvas.height=Math.max(1,Math.round(bitmap.height*ratio))
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  const scale=116/Math.max(canvas.width,canvas.height)
  thumb.width=Math.max(1,Math.round(canvas.width*scale));thumb.height=Math.max(1,Math.round(canvas.height*scale))
  thumb.getContext('2d').drawImage(canvas,0,0,thumb.width,thumb.height)
  const encode=(type,quality)=>canvas.toDataURL(type,quality).split(',')[1]
  let data=encode('image/png')
  if(data?.length>2097152){
   ctx.globalCompositeOperation='destination-over'
   ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
   for(const quality of [.92,.82,.68,.5]){
    data=encode('image/jpeg',quality)
    if(data?.length<=2097152)break
   }
  }
  if(!data||data.length>2097152)throw Error('图片过大，请裁剪后重试。')
  return {data,thumb,svg}
 }finally{bitmap.close?.()}
}
// Rasterize off screen at export resolution. Keep SVG and raster data out of
// persisted history, drafts, model instructions and the page's visible DOM.
async function renderDiagram(xml){
 try{
  const img=new Image()
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml)
  await img.decode()
  if(!img.naturalWidth||!img.naturalHeight)throw Error()
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,3072/Math.max(img.naturalWidth,img.naturalHeight))
  canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio))
  canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio))
  const g=canvas.getContext('2d',{alpha:false})
  g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height)
  g.drawImage(img,0,0,canvas.width,canvas.height)
  for(const quality of [null,.94,.85,.72,.58]){
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,quality?'image/jpeg':'image/png',quality))
   if(!blob||blob.size>1572864)continue
   const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob)
   })
   if(data)return data
  }
 }catch{}
 throw Error('高清图生成失败，请缩小选区或关闭“高清图”后重试。')
}
function bindCodexPanel(root,hide){
const fitPanel=bindPanelDrag(root)
const $=s=>root.getElementById(s),feed=$('feed'),scope=$('scope'),input=$('input'),send=$('send')
const thinking=$('thinking'),elapsed=$('elapsed')
let waitTimer
let pingTimer;
let port,mode='edit',working=false,history=[],current=null,pending=null,run=0,queuedText=''
let active=null,syncing=null,committing=false
const drafts=new Map()
let photos=[],queuedPhotos=[],preparing=false,imageInput=false
let queue=[],paused=false,running=null
function restoreDraft(reason='未完成'){
 finishTrace(reason)
 if(input.value||photos.length||preparing||queue.length){
  if(running)queue.unshift(running)
  paused=queue.length>0
 }else{input.value=queuedText;photos=queuedPhotos}
 running=null
 queuedText='';queuedPhotos=[];current=null;setBusy(false)
}
const visual=$('visual')
let visualSupported=false,supportsReview=false
function bindVisual(){
 const key='drawioVisual'
 let version=0
 const show=on=>visual.setAttribute('aria-checked',String(on===true))
 visual.onclick=async e=>{
  if(!e.isTrusted||working||pending)return
  version++
  const on=visual.getAttribute('aria-checked')!=='true'
  show(on)
  try{await chrome.storage.local.set({[key]:on})}catch{warn('高清图设置仅本页生效。')}
 }
 chrome.storage.local.get(key).then(v=>{if(!version)show(v[key])}).catch(()=>{})
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes[key]){version++;show(changes[key].newValue)}
 })
}
const model=$('model'),effort=$('effort'),customModel=$('customModel')
const settingsKey='drawioInference',validModel=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/
const levels=['none','minimal','low','medium','high','xhigh','max','ultra','persistent']
let catalog=[],preferences={},supportsOptions=false
function modelName(){return model.value==='@custom'?customModel.value.trim():model.value}
function showOptions(){
 const name=preferences.model||''
 model.replaceChildren(new Option('模型 · 默认',''),...catalog.map(m=>new Option(m.slug,m.slug)),new Option('自定义…','@custom'))
 const known=catalog.some(m=>m.slug===name)
 model.value=name&&!known?'@custom':name
 customModel.value=known?'':name
 updateLevels(preferences.effort)
}
function updateLevels(selected){
 const entry=catalog.find(m=>m.slug===modelName())
 const available=entry?.levels?.length?entry.levels:levels.filter(v=>!['none','minimal','persistent'].includes(v))
 effort.replaceChildren(new Option('推理 · 默认',''),...available.map(v=>new Option(v,v)))
 effort.value=available.includes(selected)?selected:''
 model.title='推理模型 · '+(modelName()||'跟随本机 Codex')
 effort.title='推理强度 · '+(effort.value||'跟随本机 Codex')
 customModel.hidden=$('inference').hidden||model.value!=='@custom'
}
function showOptionsState(){
 $('inference').hidden=!supportsOptions||working||!!pending
 customModel.hidden=$('inference').hidden||model.value!=='@custom'
}
function bindOptions(){
 const save=()=>{
  const name=modelName()
  if(model.value==='@custom'&&!validModel.test(name)){warn('请输入有效的模型 ID。');return}
  preferences={model:name,effort:effort.value}
  chrome.storage.local.set({[settingsKey]:preferences}).catch(()=>warn('模型设置仅本次生效。'))
 }
 model.onchange=()=>{
  customModel.value='';updateLevels(effort.value)
  if(model.value==='@custom')customModel.focus()
  else save()
 }
 customModel.onchange=()=>{updateLevels(effort.value);save()}
 effort.onchange=()=>{updateLevels(effort.value);save()}
 const restore=value=>{
  preferences={model:validModel.test(value?.model||'')?value.model:'',effort:levels.includes(value?.effort)?value.effort:''}
  showOptions()
 }
 chrome.storage.local.get(settingsKey).then(v=>restore(v[settingsKey])).catch(()=>{})
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes[settingsKey])restore(changes[settingsKey].newValue)
 })
}
function renderPhotos(){
 const tray=$('images')
 tray.replaceChildren()
 photos.forEach(({thumb},index)=>{
  const tile=document.createElement('div'),remove=document.createElement('button')
  tile.className='photo';tile.setAttribute('role','listitem')
  tile.title='参考图 '+(index+1)
  remove.type='button';remove.textContent='×';remove.title='移除图片 '+(index+1)
  remove.setAttribute('aria-label',remove.title);remove.disabled=preparing
  remove.onclick=()=>{if(!preparing){photos.splice(index,1);renderPhotos();warn();input.focus()}}
  tile.append(thumb,remove);tray.append(tile)
 })
 $('attach').disabled=!active||preparing||photos.length>=4
 updateCompose()
}
function bindImages(){
 const picker=$('picker'),box=$('composer')
 let pickedFor
 async function add(files){
  if(!active||preparing||!files.length)return
  if(photos.length+files.length>4){warn('每次最多添加 4 张图片。');return}
  const file=active
  warn();preparing=true;renderPhotos()
  try{
   const batch=[]
   for(const f of files){
    batch.push(await prepareReference(f))
    if(file!==active)return
   }
   photos.push(...batch)
  }catch(e){if(file===active)warn(e.message)}
  finally{
   if(file===active){preparing=false;renderPhotos();input.focus();drainQueue()}
  }
 }
 $('attach').onclick=e=>{if(e.isTrusted){pickedFor=active;picker.click()}}
 picker.onchange=()=>{
  const files=[...picker.files];picker.value=''
  if(pickedFor===active)add(files)
 }
 input.addEventListener('paste',e=>{
  const files=Array.from(e.clipboardData?.files||[])
  if(files.length){e.preventDefault();add(files)}
 })
 for(const kind of ['dragenter','dragover','dragleave','drop'])box.addEventListener(kind,e=>{
  e.stopPropagation()
  if(kind==='dragleave'){if(!box.contains(e.relatedTarget))box.querySelector('.box').classList.remove('drop');return}
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault()
  box.querySelector('.box').classList.toggle('drop',kind!=='drop')
  if(kind==='drop')add([...e.dataTransfer.files])
 })
}
function say(t,kind='note'){
 $('welcome').hidden=true
 const d=document.createElement('div');d.className='bubble '+kind
 if(kind==='answer')renderMarkdown(d,t)
 else d.textContent=t
 feed.insertBefore(d,thinking);feed.scrollTop=feed.scrollHeight;return d
}
function showFoldStatus(){
 $('foldStatus').textContent=!$('message').hidden?'有提示':working?'处理中…':pending?'待确认':''
}
function warn(msg=''){$('message').textContent=msg;$('message').hidden=!msg;showFoldStatus()}
let ready=false
function connection(ok,label){
 ready=ok
 $('status').textContent=ok?'Codex 已连接':label+' · 重试'
 $('status').className=ok?'ok':''
}
function connect(){
 if(working)return
 clearTimeout(pingTimer)
 if(port){const old=port;port=null;old.disconnect()}
 ready=false;warn()
 $('status').textContent='正在连接扩展后台…';$('status').className=''
 let p,background=false
 function failed(label,help){
  if(p!==port)return
  clearTimeout(pingTimer);port=null
  try{p.disconnect()}catch{}
  connection(false,label)
  if(working){run++;restoreDraft()}
  warn(help)
 }
 function timeout(){
  if(background)failed('本机连接超时','扩展已启动，但本机组件未响应。请重试。')
  else failed('扩展后台未响应','请先保存网页内容，完全重启浏览器，再打开绘图页。')
 }
 try{p=chrome.runtime.connect({name:'codex-drawio'});port=p}
 catch{connection(false,'页面需要刷新');warn('浏览器扩展已更新，请先保存图表并刷新页面。');return}
 pingTimer=setTimeout(timeout,9000)
 p.onMessage.addListener(m=>{
  if(p!==port)return
  if(m.backgroundReady){
   background=true
   if(!ready){clearTimeout(pingTimer);pingTimer=setTimeout(timeout,9000);$('status').textContent='正在连接本机…'}
   return
  }
  if(m.ready){
   clearTimeout(pingTimer);imageInput=m.imageInput===true;visualSupported=m.diagramImage===true;supportsOptions=Array.isArray(m.models)
   supportsReview=m.visualReview===true
   catalog=supportsOptions?m.models.filter(v=>validModel.test(v.slug)):[]
   showOptionsState();showOptions();connection(true);warn();return
  }
  if(m.linkError||(!ready&&m.error)){failed('本机未连接',m.linkError||m.error);return}
  if(m.cancelled)return
  if(!working||!current)return
  if(m.progress){showProgress(m.progress);return}
  if(m.error){warn(m.error);restoreDraft();return}
  const ctx=current
  if(ctx.candidate){
   if(m.reply?.trim()==='VISUAL_OK'&&Array.isArray(m.changes)&&!m.changes.length){
    showProgress({kind:'canvas',done:true,text:'第 '+ctx.checks+' 次视觉复查通过'})
    m=ctx.candidate;delete ctx.candidate
   }else{
    const reason=String(m.reply||'没有收到明确的复查结果').slice(0,240)
    if(ctx.checks>=3||!Array.isArray(m.changes)||!m.changes.length||
       !m.changes.every(o=>['move','resize','style','route','waypoints','edgeLabel'].includes(o.op)&&ctx.previewIds.has(o.id))){
     warn('视觉复查未通过，原图未改动。'+reason);restoreDraft('复查未通过');return
    }
    showProgress({kind:'canvas',done:true,text:'正在修正 · '+reason})
    ctx.candidate.changes.push(...m.changes)
    ctx.prepared.push(...m.changes)
    checkVisual(ctx);return
   }
  }
  if(m.changes?.some(o=>['icon','replaceIcon'].includes(o.op)&&o.asset?.startsWith('attachment:'))){
   ctx.iconRefs=queuedPhotos.map(p=>p.svg||'data:image/'+(p.data.startsWith('/9j/')?'jpeg':'png')+','+p.data)
  }
  if(ctx.mode==='edit'&&m.changes?.length&&!ctx.checks){
   if(!supportsReview){warn('请更新本机连接组件以完成视觉复查，原图未改动。');restoreDraft('需要更新');return}
   ctx.candidate=m;ctx.checks=0
   checkVisual(ctx);return
  }
  queuedPhotos=[];queuedText='';current=null;running=null;finishTrace('已完成');setBusy(false)
  say(m.reply,'answer')
  if(ctx.checks)say('视觉复查通过'+(ctx.checks>1?' · 已自动修正 '+(ctx.checks-1)+' 轮':''))
  if(m.changes?.length&&ctx.mode==='edit')review(ctx,m)
  else{remember(ctx,m.reply,'无改动');drainQueue()}
 })
 p.onDisconnect.addListener(()=>{
  void chrome.runtime.lastError
  if(background||ready)failed('本机连接已断开','请点击“重试”。若扩展刚更新，请先保存并刷新绘图页。')
  else failed('扩展后台未响应','请先保存并刷新绘图页。若仍无法连接，请完全重启浏览器。')
 })
 try{p.postMessage({type:'ping',capabilities:true})}catch{failed('页面需要刷新','请先保存图表并刷新页面。')}
}
async function fileHistory(file,action,turn){
 const result=await chrome.runtime.sendMessage({type:'fileHistory',key:file.key,action,turn})
 if(!result||result.error)throw Error(result?.error||'本地会话暂时不可用。')
 return result.turns
}
function remember(ctx,reply,state){
 if(ctx.instance!==active?.instance)return
 const turn={question:ctx.prompt,reply:reply.slice(0,4000),state}
 history=[...history,turn].slice(-5)
 if(active.key)fileHistory(active,'append',turn).catch(()=>{
  if(ctx.instance===active?.instance)$('fileState').textContent='会话未保存'
 })
}
function clearFeed(){
 feed.querySelectorAll('.bubble,.review,.trace').forEach(e=>e.remove())
 $('welcome').hidden=true
}
function renderTurns(){
 clearFeed()
 for(const turn of history){
  say(turn.question,'mine');say(turn.reply,'answer')
  if(turn.state!=='无改动')say(turn.state)
 }
}
function fileKey(file){return file.key||file.instance}
async function switchFile(file){
 const reconnect=working&&!!current
 stop()
 if(active){
  const key=fileKey(active)
  drafts.delete(key)
  drafts.set(key,{draft:input.value,history,mode,scope:scope.value,review:pending?.proposal,photos,queue,instance:active.instance})
  if(drafts.size>12)drafts.delete(drafts.keys().next().value)
 }
 queue=[];paused=false;renderQueue()
 active=file;pending=null;history=[];queuedText='';input.value='';clearFeed()
 preparing=false;photos=[];renderPhotos()
 if(ready)warn()
 input.disabled=send.disabled=$('reset').disabled=true
 if(!file){
  $('fileName').textContent=$('fileName').title='请打开绘图文件'
  $('fileState').textContent=''
  if(reconnect)connect()
  return
 }
 $('fileName').textContent=$('fileName').title=file.name
 $('fileState').textContent=file.key?'正在恢复…':'临时会话'
 const prior=file.promotedFrom&&drafts.has(file.promotedFrom)?file.promotedFrom:fileKey(file)
 const saved=drafts.get(prior)
 drafts.delete(prior)
 setMode(saved?.mode||'edit');scope.value=saved?.scope||'selection'
 input.value=saved?.draft||''
 if(saved&&(saved.instance===file.instance||file.promotedFrom===saved.instance)){
  photos=saved.photos;queue=saved.queue||[];paused=queue.length>0;renderQueue()
 }
 renderPhotos()
 if(reconnect)connect()
 history=saved?.history||[]
 if(file.key){
  try{
   const stored=await fileHistory(file,'load')
   if(prior===file.promotedFrom&&!stored.length&&history.length){
    for(const turn of history)await fileHistory(file,'append',turn)
   }else history=stored
   $('fileState').textContent='文件会话'
  }
  catch{$('fileState').textContent='仅本次可用'}
 }
 renderTurns()
 $('reset').disabled=false;setBusy(false)
 if(saved?.review){
  const {ctx,m}=saved.review
  if(ctx.instance===file.instance){
   say(ctx.prompt,'mine');say(m.reply,'answer');review(ctx,m,true)
  }else{
   if(!input.value)input.value=ctx.prompt
   say('文件已重新打开，上次未确认的修改已失效，请重新发送。')
  }
 }
}
function syncFile(){
 if(syncing)return syncing
 if(committing||document.hidden||!chrome.runtime?.id)return
 syncing=(async()=>{
  try{
   const {file}=await canvas('document',{scope:'page'})
   if(!committing&&file?.instance!==active?.instance)await switchFile(file)
   if(!file&&!active)$('fileName').textContent='请打开绘图文件'
  }catch{
   if(!active)$('fileName').textContent='请打开绘图文件'
  }
 })().finally(()=>{syncing=null})
 return syncing
}
function trackFile(){
 input.disabled=send.disabled=$('reset').disabled=true
 const observer=new MutationObserver(()=>syncFile())
 const title=document.querySelector('title')
 if(title)observer.observe(title,{childList:true,characterData:true,subtree:true})
 for(const event of ['hashchange','focus','pageshow'])window.addEventListener(event,syncFile)
 document.addEventListener('visibilitychange',syncFile)
 document.addEventListener('visibilitychange',drainQueue)
 const timer=setInterval(()=>{
  if(!chrome.runtime?.id){clearInterval(timer);observer.disconnect();return}
  if(working||root.host.getClientRects().length)syncFile()
 },1100)
 syncFile()
}
const approvalButtons=[...root.querySelectorAll('[data-approval]')]
const approvalHints={
 manual:'每批修改都需要你确认。',
 smart:'自动应用修改。只要包含删除，整批都要确认。',
 auto:'包括删除在内的所有修改都会直接应用。'
}
let approval='manual',preferenceVersion=0
function showApproval(value){
 approval=Object.hasOwn(approvalHints,value)?value:'manual'
 $('approval').dataset.mode=approval
 $('approvalHint').textContent=approvalHints[approval]
 for(const b of approvalButtons)b.setAttribute('aria-pressed',String(b.dataset.approval===approval))
}
function bindApproval(){
 const key='drawioEditApproval'
 for(const b of approvalButtons)b.onclick=async e=>{
  if(!e.isTrusted||working||pending||mode!=='edit')return
  const version=++preferenceVersion
  showApproval(b.dataset.approval)
  try{await chrome.storage.local.set({[key]:approval})}
  catch{if(version===preferenceVersion)$('approvalHint').textContent=approvalHints[approval]+' 本次选择仅在当前页有效。'}
 }
 if(!chrome.storage?.local)return
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local'||!changes[key])return
  preferenceVersion++
  showApproval(changes[key].newValue)
 })
 chrome.storage.local.get(key).then(data=>{
  if(!preferenceVersion)showApproval(data[key])
 }).catch(()=>{})
}
const nonDeleting=new Set(['rename','move','resize','style','add','icon','replaceIcon','connect','route','waypoints','edgeLabel','endpoint'])
function permitsAuto(policy,changes){
 return policy==='auto'||(policy==='smart'&&changes.every(o=>nonDeleting.has(o.op)))
}
function setMode(m){mode=m;$('approval').hidden=m!=='edit';for(const k of ['ask','edit'])$(k).setAttribute('aria-pressed',String(k===m));input.placeholder=m==='ask'?'询问图中的结构或设计…':'描述你想做的修改…'}
let trace=null,startedAt=0
function beginTrace(ctx){
 const details=document.createElement('details'),title=document.createElement('summary'),list=document.createElement('ol')
 details.className='trace';details.open=true
 title.textContent='执行过程'
 details.append(title,list);feed.insertBefore(details,thinking)
 trace={details,title,list,rows:new Map()}
 showProgress({kind:'canvas',done:true,text:'已读取 '+ctx.cells.length+' 个元素'+(ctx.visual?'及画布高清图':'')})
}
function showProgress({kind,id,done,failed,text}){
 if(!trace)return
 const labels={web_search:'联网搜索',file:'查阅本地文件',command_execution:'执行本地命令',tool_call:'调用工具',mcp_tool_call:'调用工具'}
 if(!Object.hasOwn(labels,kind)&&kind!=='agent_message'&&kind!=='canvas')return
 const note=kind==='agent_message'||kind==='canvas'
 const caption=note?String(text||'').trim().slice(0,510):labels[kind]
 if(!caption)return
 const follow=feed.scrollHeight-feed.scrollTop-feed.clientHeight<100
 const key=id?(current?.checks||0)+':'+kind+':'+id:null
 let row=key&&trace.rows.get(key)
 if(!row){
  if(trace.list.childElementCount>=60)return
  row=document.createElement('li')
  const time=document.createElement('time')
  time.textContent=Math.floor((performance.now()-startedAt)/1000)+'s'
  row.append(time,document.createElement('span'));trace.list.append(row)
  if(key)trace.rows.set(key,row)
 }
 row.dataset.state=failed?'failed':done?'done':'running'
 row.lastChild.textContent=note?caption:caption+(failed?' · 失败':done?' · 完成':'…')
 if(!note)$('phase').textContent=done?(current?.checks?'正在视觉复查':'Codex 正在处理'):'正在'+caption
 if(follow)feed.scrollTop=feed.scrollHeight
}
function finishTrace(label){
 if(!trace)return
 for(const li of trace.list.querySelectorAll('[data-state=running]')){
  li.dataset.state='ended';li.lastChild.textContent=li.lastChild.textContent.replace(/…$/,' · 已结束')
 }
 trace.title.textContent='执行过程 · '+label+' · '+Math.floor((performance.now()-startedAt)/1000)+' 秒'
 trace.details.open=false;trace=null
}
function showActivity(on){
 clearInterval(waitTimer)
 $('composer').classList.toggle('busy',on)
 $('hint').hidden=on
 elapsed.hidden=thinking.hidden=!on
 if(!on){
  elapsed.textContent=$('phase').textContent=''
  return
 }
 const start=startedAt=performance.now()
 function tick(){
  const seconds=Math.floor((performance.now()-start)/1000)
  const two=n=>String(n).padStart(2,'0')
  elapsed.textContent='已等待 '+two(Math.floor(seconds/60))+':'+two(seconds%60)
 }
 $('phase').textContent='正在读取画布'
 feed.scrollTop=feed.scrollHeight
 tick()
 waitTimer=setInterval(tick,1000)
}
function setBusy(on){
 if(working!==on)showActivity(on)
 working=on
 showFoldStatus()
 visual.disabled=on||!!pending
 showOptionsState()
 send.textContent=on?'停止':'发送 ↑';send.title=on?'停止当前请求':'Ctrl + Enter 发送';send.classList.toggle('stop',on)
 input.disabled=!active;scope.disabled=false;$('status').disabled=on
 if(on)input.placeholder='可以继续输入，Ctrl + Enter 加入队列'
 else setMode(mode)
 renderPhotos()
 renderQueue()
 for(const b of approvalButtons)b.disabled=on||!!pending
 $('hint').textContent=pending?'请先处理建议':'Ctrl + Enter 发送'
}
async function canvas(action,ctx,ops,visual=false){
 const {revision,identity}=ctx
 const result=await chrome.runtime.sendMessage({type:'canvas',action,scope:ctx.scope,revision,identity,instance:ctx.instance,ops,allowEmpty:true,visual})
 if(!result||result.error)throw Error(result?.error||'无法读取画布，请刷新绘图页。')
 return result
}
async function checkVisual(ctx){
 const round=++ctx.checks
 try{
  $('phase').textContent='正在生成修改后预览'
  if(!ctx.prepared)ctx.prepared=await prepareIcons(ctx.candidate.changes,ctx.iconRefs)
  if(current!==ctx)return
  const draft=await canvas('preview',ctx,ctx.prepared)
  if(current!==ctx)return
  ctx.previewIds=new Set(draft.cells.map(c=>c.id))
  const diagramImage=await renderDiagram(draft.visualSvg)
  if(current!==ctx)return
  const check=await canvas('read',ctx)
  if(current!==ctx)return
  if(check.revision!==ctx.revision||check.identity!==ctx.identity)throw Error('画布或选区已经变化，请重新发送。')
  $('phase').textContent='正在视觉复查 · 第 '+round+' 次'
  showProgress({kind:'canvas',done:true,text:'已生成修改后预览 · 第 '+round+' 次视觉复查'})
  port.postMessage({type:'ask',progress:true,visualReview:true,mode:'edit',scope:ctx.scope,prompt:ctx.prompt,
   diagramImage,cells:draft.cells,history:[],images:queuedPhotos.map(p=>p.data),...running.options})
 }catch(e){
  if(current===ctx){warn('无法完成视觉复查，原图未改动。'+e.message);restoreDraft('复查中断')}
 }
}
const keys={fillColor:'填充色',strokeColor:'描边色',fontColor:'文字颜色',swimlaneFillColor:'泳道背景',fontSize:'字号',fontStyle:'字形',strokeWidth:'线宽',dashed:'虚线',rounded:'圆角',align:'对齐'}
// Only paginate the preview. Approval, validation and undo cover the full transaction.
const previewSize=80
function review(ctx,m,restored=false){
 const labels=new Map(ctx.cells.map(c=>[c.id,c.text?.trim()||c.id]))
 const label=id=>String(labels.get(id)||id).slice(0,48)
 const panel=document.createElement('section');panel.className='review';pending=panel
 panel.proposal={ctx,m}
 const title=document.createElement('b');title.textContent=m.changes.length+' 项待确认修改'+(m.changes.some(o=>o.op==='remove')?' · 含删除':'')
 const ol=document.createElement('ol')
 function renderChange(o){
  const li=document.createElement('li')
  const name=label(o.id)
  const texts={rename:name+' → '+o.text,move:name+' · 位移 ('+o.dx+', '+o.dy+')',resize:name+' · 尺寸 '+o.width+' × '+o.height,style:name+' · '+keys[o.key]+' → '+o.value,add:'新增「'+o.text+'」 ('+o.x+', '+o.y+')',connect:'连接 '+label(o.source)+' → '+label(o.target)+(o.text?' · '+o.text:''),remove:'删除「'+name+'」及其子项'}
  const routes={auto:'自动拉直',horizontal:'水平拉直',vertical:'竖直拉直',straight:'直连',orthogonal:'正交折线',curved:'曲线'}
  if(o.op==='icon')texts.icon='新增图标 '+iconTitle(o.asset)+' · '+o.width+' × '+o.height
  if(o.op==='replaceIcon')texts.replaceIcon=name+' · 替换为 '+iconTitle(o.asset)
  if(o.op==='route')texts.route=name+' · '+routes[o.mode]
  if(o.op==='endpoint')texts.endpoint=name+' · '+(o.end==='source'?'起点':'终点')+' → '+(o.node===null?'自由端点':label(o.node))+' ('+o.x+', '+o.y+')'
  if(o.op==='waypoints')texts.waypoints=name+' · '+(o.points?.length?'设置 '+o.points.length+' 个折点':'清除折点')
  if(o.op==='edgeLabel')texts.edgeLabel=name+' · 移动连线文字 ('+o.dx+', '+o.dy+')'
  li.textContent=texts[o.op]||'未知修改';ol.append(li)
  if(o.op==='add'||o.op==='rename')labels.set(o.id,o.text)
 }
 let shown=0
 const more=document.createElement('button')
 more.className='plain more'
 function showMore(){
  const end=Math.min(shown+previewSize,m.changes.length)
  while(shown<end)renderChange(m.changes[shown++])
  more.hidden=shown===m.changes.length
  more.textContent='继续查看（已显示 '+shown+' / '+m.changes.length+' 项）'
 }
 more.onclick=()=>{
  const next=shown
  showMore()
  ol.scrollTop+=ol.children[next].getBoundingClientRect().top-ol.getBoundingClientRect().top-8
 }
 showMore()
 const actions=document.createElement('div');actions.className='reviewActions'
 const discard=document.createElement('button'),apply=document.createElement('button');discard.textContent='放弃';apply.textContent='应用到画布';apply.className='primary'
 if(!more.hidden)apply.textContent='应用全部 '+m.changes.length+' 项'
 function finish(status){remember(ctx,m.reply,status);panel.remove();pending=null;setBusy(false);say(status);drainQueue()}
 discard.onclick=()=>{warn();finish('已放弃，画布没有变化。');input.focus()}
 // Manual and automatic edits share the same conflict checks and undo transaction.
 async function commit(automatic){
  if(pending!==panel||apply.disabled)return
  committing=true;discard.disabled=apply.disabled=$('reset').disabled=true;warn()
  if(automatic)$('hint').textContent='正在核对画布…'
  try{
   if(m.changes.some(o=>o.op==='icon'||o.op==='replaceIcon'))apply.textContent='正在准备图标…'
   const ops=ctx.prepared||await prepareIcons(m.changes,ctx.iconRefs)
   if(pending!==panel||active?.instance!==ctx.instance)throw Error('文件已切换，请重新发送。')
   const now=await canvas('read',ctx)
   if(now.revision!==ctx.revision||now.identity!==ctx.identity)throw Error('画布、文件或选区已变化。请恢复原选区或重新发送。')
   if(automatic&&!permitsAuto(approval,m.changes))throw Error('确认方式已变更，请核对这批修改。')
   const result=await canvas('apply',ctx,ops)
   finish((automatic?'已自动应用 ':'已应用 ')+result.applied+' 项。回到画布按 Ctrl + Z 撤销，Ctrl + S 保存。')
  }catch(e){
   if(pending!==panel)return
   apply.textContent='应用到画布'
   panel.hidden=false;setBusy(false)
   warn(automatic?'自动应用已暂停。'+e.message:e.message)
   feed.scrollTop=feed.scrollHeight
  }finally{committing=false;discard.disabled=apply.disabled=$('reset').disabled=false;syncFile()}
 }
 apply.onclick=e=>{if(e.isTrusted)commit(false)}
 // A change in another tab can restrict an in-flight request, never escalate it.
 const automatic=!restored&&permitsAuto(ctx.approval,m.changes)&&permitsAuto(approval,m.changes)
 panel.hidden=automatic
 actions.append(discard,apply);panel.append(title,ol,more,actions);feed.append(panel);setBusy(false);feed.scrollTop=feed.scrollHeight
 if(automatic)commit(true)
}
function stop(){
 run++
 if(!working)return
 try{if(current)port?.postMessage({type:'cancel'})}catch{ /* The port may already be disconnected. */ }
 restoreDraft('已停止')
}
function updateCompose(){
 const waiting=working||!!pending||queue.length>0
 send.hidden=waiting&&!working
 send.disabled=!active||(!working&&(preparing||!!pending))
 $('enqueue').hidden=!waiting
 $('enqueue').disabled=!active||preparing||(!input.value.trim()&&!photos.length)
}
function renderQueue(){
 const box=$('queue'),list=$('queueItems')
 box.hidden=!queue.length
 if(!queue.length){paused=false;box.open=false}
 if(paused)box.open=true
 $('resumeQueue').hidden=!paused
 $('queueTitle').textContent=(paused?'已暂停':pending?'等待确认':'排队中')+' · '+queue.length+' 条'
 list.replaceChildren()
 queue.forEach((job,i)=>{
  const row=document.createElement('li'),label=document.createElement('span'),remove=document.createElement('button')
  label.textContent=(i+1)+'. '+(job.mode==='ask'?'提问':'修改')+' · '+(job.text.trim()||'图片')+(job.photos.length?' · '+job.photos.length+' 张图':'')
  label.title=label.textContent
  remove.textContent='移除';remove.onclick=()=>{queue.splice(i,1);renderQueue()}
  row.append(label,remove);list.append(row)
 })
 updateCompose()
}
function drainQueue(){
 if(!queue.length||paused||working||pending||document.hidden||preparing)return
 const owner=active
 setTimeout(async()=>{
  await syncFile()
  if(!owner||owner!==active||!queue.length||paused||working||pending||committing||document.hidden||preparing)return
  if(!ready||!port){paused=true;renderQueue();return}
  const next=queue.shift()
  startRequest(next)
 },0)
}
function submit(){
 if(!active||preparing||(!input.value.trim()&&!photos.length))return
 if(!ready||!port){if(!port)connect();return}
 if(photos.length&&!imageInput){warn('本机连接尚不支持附图，请更新本机组件后重新连接。');return}
 const withDiagram=visual.getAttribute('aria-checked')==='true'
 if(withDiagram&&!visualSupported){warn('请更新本机连接以发送高清图，或关闭“高清图”后重试。');return}
 if(supportsOptions&&model.value&&!validModel.test(modelName())){warn('请输入有效的模型 ID。');customModel.focus();return}
 const options=supportsOptions?{model:modelName(),effort:effort.value}:{}
 const job={text:input.value,photos,mode:input.value.trim()?mode:'ask',approval,scope:scope.value,withDiagram,options}
 input.value='';photos=[];input.focus({preventScroll:true})
 if(working||pending||committing||queue.length){
  queue.push(job);renderQueue();renderPhotos();drainQueue();return
 }
 startRequest(job)
}
async function startRequest(job){
 const {withDiagram,options}=job
 running=job;warn();queuedText=job.text;queuedPhotos=job.photos;const ticket=++run
 const ctx={mode:job.mode,approval:job.approval,scope:job.scope,prompt:queuedText.trim()||'请描述所附图片。',instance:active.instance,imageCount:queuedPhotos.length}
 setBusy(true)
 try{
  if(withDiagram)$('phase').textContent='正在生成高清图'
  const {visualSvg,...data}=await canvas('read',ctx,undefined,withDiagram);if(ticket!==run)return
  Object.assign(ctx,data)
  let diagramImage
  if(visualSvg){
   diagramImage=await renderDiagram(visualSvg)
   if(ticket!==run)return
   const check=await canvas('read',ctx)
   if(ticket!==run)return
   if(check.revision!==ctx.revision||check.identity!==ctx.identity)throw Error('生成高清图时画布或选区有变化，请重新发送。')
  }
  if(active.key){
   const latest=await fileHistory(active,'load')
   if(ticket!==run||ctx.instance!==active?.instance)return
   if(JSON.stringify(history)!==JSON.stringify(latest)){history=latest;renderTurns()}
  }
  current=ctx
  say(ctx.prompt,'mine');say((ctx.scope==='page'?'当前页':'选区')+' · '+ctx.cells.length+' 个元素'+(diagramImage?' · 已附高清图':'')+(ctx.imageCount?' · '+ctx.imageCount+' 张参考图':''))
  ctx.visual=!!diagramImage;beginTrace(ctx)
  port.postMessage({type:'ask',progress:true,mode:ctx.mode,scope:ctx.scope,prompt:ctx.prompt,cells:ctx.cells,history:history.map(t=>({...t,reply:t.reply.slice(0,1100)})),diagramImage,images:ctx.imageCount?queuedPhotos.map(p=>p.data):undefined,...options})
  $('phase').textContent='Codex 正在思考'
 }catch(e){if(ticket===run){warn(e.message);restoreDraft();syncFile()}}
}
function bindControls(){
$('reset').onclick=async e=>{
 if(!e.isTrusted||!active||committing||preparing)return
 const file=active
 await syncFile()
 if(active!==file||committing)return
 stop();queue=[];pending=null;history=[];photos=[];input.value='';clearFeed();setBusy(false);warn();input.focus()
 if(file.key)try{await fileHistory(file,'clear')}catch{if(active===file)warn('未能清除本地会话，请重试。')}
}
send.onclick=e=>{
 if(!e.isTrusted)return
 if(working){stop();say('已停止。');return}
 submit()
}
$('status').onclick=connect
$('enqueue').onclick=e=>{if(e.isTrusted)submit()}
$('resumeQueue').onclick=()=>{paused=false;renderQueue();drainQueue()}
input.addEventListener('input',updateCompose)
for(const k of ['ask','edit'])$(k).onclick=()=>setMode(k)
for(const b of root.querySelectorAll('.example'))b.onclick=()=>{if(!working){setMode(b.textContent.startsWith('解释')?'ask':'edit');input.value=b.textContent;input.focus()}}
input.onkeydown=e=>{if(e.isTrusted&&!e.isComposing&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();submit()}}
}

$('hideDock').onclick=hide
for(const kind of ['keydown','keyup','keypress','pointerdown','mousedown','click','dblclick','wheel','paste','copy','cut','contextmenu']){
 root.addEventListener(kind,e=>{
  e.stopPropagation()
  if(kind==='keydown'&&e.key==='Escape'&&!e.isComposing)hide()
 })
}
bindApproval()
bindVisual()
bindOptions()
bindImages()
bindControls()
trackFile()
connect()
return {focus(){fitPanel();Promise.resolve(syncFile()).then(()=>{if(root.host.getClientRects().length)input.focus({preventScroll:true})})}}
}
