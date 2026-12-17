'use strict';
(() => {
 const btn=document.createElement('button');
 btn.type='button';btn.dataset.localCodex='open';btn.textContent='Codex';
 btn.setAttribute('aria-label','打开 Codex 协作侧栏');
 btn.title='打开本机 Codex 协作侧栏';

 let shell,view,opened=false;
 btn.setAttribute('aria-expanded','false');
 const version=chrome.runtime.getManifest().version;
 btn.title='Codex 协作 · v'+version;
 function setOpen(value){
  opened=value;
  if(value&&!shell){
   shell=document.createElement('div');
   shell.dataset.localCodexPanel=version;
   shell.style.cssText='all:initial;position:fixed;right:12px;top:clamp(60px,11vh,110px);bottom:16px;width:min(390px,calc(100vw - 24px));z-index:1000;background:#fbfcfe;border:1px solid #b6c5d8;border-radius:12px;box-shadow:0 10px 38px #162d4b35;overflow:hidden;';
   const root=shell.attachShadow({mode:'closed'});
   document.body.append(shell);
   try{
    renderCodexPanel(root);
    view=bindCodexPanel(root,()=>setOpen(false));
   }catch(err){
    const msg=document.createElement('div');
    msg.style.cssText='background:white;color:#253c54;padding:18px;font:15px/1.7 sans-serif';
    msg.textContent='初始化界面失败（'+version+'）。请收起并刷新绘图页。';
    root.replaceChildren(msg);
   }
  }
  if(!shell)return;
  if(!shell.isConnected)document.body.append(shell);
  shell.style.display=value?'block':'none';
  btn.setAttribute('aria-expanded',String(value));
  if(value)view?.focus();else btn.focus({preventScroll:true});
 }
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||msg?.type!=='toggle')return;
  setOpen(!opened);reply({opened});
 });
 for(const kind of ['pointerdown','mousedown','mouseup','pointerup'])btn.addEventListener(kind,e=>e.stopPropagation());
 btn.addEventListener('click',e=>{
  if(!e.isTrusted)return;
  e.preventDefault();e.stopPropagation();
  if(!chrome.runtime?.id){alert('请保存图表后刷新页面，加载新版本。');return}
  setOpen(!opened);
 });
 let canvas,menu,frame=0;
 const visible=el=>el?.clientWidth>0&&el?.clientHeight>0&&getComputedStyle(el).visibility==='visible';
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(layout)};
 const resize=new ResizeObserver(schedule);
 function layout(){
  frame=0;
  const nextCanvas=[...document.querySelectorAll('.geDiagramContainer')].find(visible);
  const nextMenu=document.querySelector('.geMenubar');
  if(nextCanvas!==canvas||nextMenu!==menu){
   resize.disconnect();canvas=nextCanvas;menu=nextMenu;
   if(canvas)resize.observe(canvas);
   if(menu)resize.observe(menu);
  }
  if(!canvas){btn.remove();return}
  const native=visible(menu)&&window.innerWidth>=800;
  const parent=native?menu:document.body;
  if(btn.parentNode!==parent)parent.append(btn);
  if(native){
   btn.className='';btn.dataset.placement='menu';
   btn.style.cssText='display:inline-flex;align-items:center;vertical-align:middle;cursor:pointer;font:600 13px "Segoe UI",sans-serif;color:inherit;background:transparent;border:none;border-inline-start:1px solid #929ca766;margin-inline-start:4px;padding:3px 12px;height:25px';
  }else{
   const r=canvas.getBoundingClientRect();
   btn.className='';btn.dataset.placement='canvas';
   btn.style.cssText='position:fixed;display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:72px;height:32px;border:1px solid #133c78;border-radius:8px;color:#fff;background:#194e95;box-shadow:0 2px 6px #10263e30;z-index:9;cursor:pointer;font:600 14px "Segoe UI",sans-serif;right:'+Math.max(20,Math.round(innerWidth-r.right)+22)+'px;bottom:'+Math.max(20,Math.round(innerHeight-r.bottom)+22)+'px;';
  }
 }
 window.addEventListener('resize',schedule);
 window.addEventListener('pageshow',schedule);
 new MutationObserver(schedule).observe(document.body,{childList:true});
 schedule();
})();
