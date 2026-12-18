'use strict';
// Local static DOM, constructed without iframe, remote assets or HTML parsing.
function renderCodexPanel(root){
 const style=new CSSStyleSheet()
 style.replaceSync(".surface{color-scheme:light;text-align:left;direction:ltr;font:14px/1.6 \"Segoe UI\",\"Microsoft YaHei\",sans-serif;color:#1c2c41;background:#fbfcfe;--blue:#194e95;--line:#dce3eb;--dim:#617187}*{box-sizing:border-box}.surface{margin:0;display:flex;flex-direction:column;height:100%;overflow:hidden}button,textarea,select{font:inherit;color:inherit}button,select{cursor:pointer;border-radius:8px;background:#fff;border:1px solid var(--line);padding:6px 12px}button:hover,select:hover{border-color:#9db6db;background:#f0f6ff}button:disabled,select:disabled{opacity:.55;cursor:default}button:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid #7eacea}header,.state,.brand,.actions,.tools,.reviewActions{display:flex;align-items:center;justify-content:space-between;gap:8px}header{padding:17px 16px 8px;background:#fff}.brand{font-size:17px}.plain,#status{border:0;padding:4px;background:none;color:var(--blue);font-size:13px}.state{padding:0 17px 12px;border-bottom:1px solid var(--line);background:#fff}#status,.state,.foot,.actions span,.counter{font-size:12px;color:var(--dim)}#status{padding:0}#status:before{content:'';display:inline-block;background:#c08935;width:7px;height:7px;border-radius:50%;margin-right:7px;vertical-align:1px}#status.ok:before{background:#219370}main{min-height:0;overflow:auto;flex:1;padding:16px;scrollbar-width:thin}#welcome{margin:clamp(5px,8vh,88px) 0 18px}h1{font-size:20px;letter-spacing:.3px;margin:0 0 6px}p{margin:0 0 18px;color:var(--dim)}.example{width:100%;text-align:left;margin:4px 0;padding:10px 12px;font-size:13px}.example:after{content:'↗';float:right;color:var(--dim)}.bubble{margin:0 0 15px;white-space:pre-wrap;overflow-wrap:anywhere}.mine{background:#e7f0fe;padding:10px 14px;border-radius:14px 14px 2px 14px;width:fit-content;max-width:93%;margin-left:auto}.answer:before{content:'Codex';display:block;color:var(--blue);font-weight:650;margin-bottom:5px}.note{color:var(--dim);font-size:13px}.review{margin-bottom:13px;background:white;border:1px solid #b5c9e5;border-radius:10px;overflow:hidden}.review b{display:block;padding:10px 12px;background:#eef5ff;color:var(--blue)}.review ol{margin:0;padding:8px 12px 8px 31px;max-height:33vh;overflow:auto;overflow-wrap:anywhere;font-size:13px}.review li{padding:4px 0}.review li::marker{color:var(--dim)}.reviewActions{padding:10px;border-top:1px solid var(--line)}.primary,.primary:hover{color:white;background:var(--blue);border-color:var(--blue);font-weight:600}.primary:hover{filter:brightness(1.1)}#message{font-size:13px;color:#843f18;background:#fff4e9;padding:10px 16px;white-space:pre-line;overflow-wrap:anywhere;max-height:120px;overflow:auto}#composer{padding:11px 14px 13px;background:white;border-top:1px solid var(--line)}.tools{margin-bottom:10px}.tabs{border-radius:8px;background:#eef2f7;padding:3px;display:flex;gap:2px}.tabs button{padding:4px 12px;border:0;background:none;color:var(--dim);font-size:13px}.tabs button[aria-pressed=true]{color:var(--blue);font-weight:bold;background:white;box-shadow:0 1px 2px #25365024;border-radius:6px}select{font-size:13px;padding:6px 7px}.box{border:1px solid #bccada;border-radius:12px;padding:10px}.box:focus-within{border-color:#346bb3}textarea{display:block;resize:vertical;border:none;width:100%;background:transparent;min-height:48px;max-height:23vh;outline:none!important;padding:0 1px}.actions{margin-top:7px}.actions button{font-size:13px;padding:6px 15px}.foot{margin-top:8px;line-height:1.55}#send.stop{background:#fff;color:#9c402a;border-color:#dba693}\n@media(max-height:580px){.foot{display:none}header{padding-top:8px}#welcome{margin:0}textarea{height:55px}}\r\n\n#hideDock{border:0;background:#eef2f7;color:#28405c;font:22px/26px sans-serif;width:28px;height:28px;padding:0}#hideDock:hover{background:#d8e4f5}\n\n[hidden]{display:none!important}.mark{font:700 16px/29px monospace;background:#194e95;color:white;width:30px;text-align:center;border-radius:8px}.state span{font-size:11px}")
 const approvalStyle=new CSSStyleSheet()
 approvalStyle.replaceSync(`
  #approval{margin:0 0 10px}
  .tools #scope{min-width:0;max-width:40%;padding-inline:5px}
  #visual{display:flex;align-items:center;gap:5px;font-size:12px;white-space:nowrap;padding:5px 7px;color:#506580}
  #visual i{background:#98a7b8;border-radius:9px;width:24px;height:14px;padding:2px}
  #visual i:before{content:"";display:block;width:10px;height:10px;background:white;border-radius:50%}
  #visual[aria-checked=true]{background:#edf5ff;color:var(--blue);border-color:#b7d0f0}
  #visual[aria-checked=true] i{background:var(--blue)}
  #visual[aria-checked=true] i:before{transform:translateX(10px)}
  @media(max-width:370px){.tools{flex-wrap:wrap;gap:4px}}
  .box.drop{background:#f0f6ff;outline:2px dashed #346bb3}
  .actions #attach{display:flex;align-items:center;gap:4px;padding:5px 8px;color:var(--blue);white-space:nowrap}
  .actions{gap:5px}
  #inference{display:flex;gap:2px;min-width:0;flex:1}
  #inference select{font-size:12px;min-width:0;padding:5px 0;color:#374e6a;border-color:transparent;text-overflow:ellipsis}
  #model{flex:1.4}
  #effort{flex:1}
  #customModel{width:100%;border:1px solid var(--line);border-radius:6px;padding:5px 8px;margin-top:6px;font:inherit;font-size:13px}
  #inference:not([hidden])~#hint{display:none}
  .actions #send{padding:6px 11px;white-space:nowrap}
  #attach::before{content:"+";font:19px/1 "Segoe UI",sans-serif}
  .actions #hint,.actions #elapsed{margin-right:auto;white-space:nowrap}
  #images{display:flex;gap:9px;margin:2px 0 9px;align-items:center}
  #images:empty{display:none}
  .photo{position:relative;width:min(58px,21%);aspect-ratio:1.2;display:grid;place-items:center;border:1px solid var(--line);border-radius:8px;background:#f3f6fa}
  .photo canvas{max-width:100%;max-height:100%;object-fit:contain;border-radius:7px;position:absolute}
  .photo button{position:absolute;right:-5px;top:-6px;width:20px;height:20px;padding:0;border-radius:50%;font:16px/16px sans-serif;color:#fff;background:#314967;border:1px solid white}
  .photo button:hover{background:#a62f27}
  @media(max-height:600px){.photo{max-width:42px}}
  @media(max-width:360px){.actions #hint{display:none}}
  .review .more{display:block;width:100%;padding:6px;background:#f4f8ff;border-radius:0}
  #approval .tabs button{flex:1;padding:4px 0;white-space:nowrap}
  #approvalHint{display:block;color:var(--dim);font-size:12px;margin-top:4px}
  #approval[data-mode="auto"] #approvalHint{color:#94440c}
  #approval[data-mode="auto"] button[aria-pressed=true]{color:#94440c}
  .binding{display:flex;gap:8px;align-items:center;padding:7px 16px;background:#f0f5fc;color:#284665;font-size:12px;border-bottom:1px solid var(--line)}
  #fileName{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;font-weight:600}
  #fileState{color:var(--dim);white-space:nowrap}
  @media(max-height:580px){#approval{margin-bottom:5px}#composer{padding-top:6px}.tools{margin-bottom:5px}}
 `)
 const activityStyle=new CSSStyleSheet()
 activityStyle.replaceSync(`
  .surface{container-type:size}
  @container (max-height:600px){
   .foot{display:none}
   header{padding-top:8px}
   #welcome{margin:0}
   #approval,.tools{margin-bottom:5px}
   #composer{padding-top:6px}
   textarea{height:55px;max-height:20cqh}
   .photo{max-width:42px}
  }
  @container (max-width:370px){.tools{flex-wrap:wrap;gap:4px}}
  .resize{position:absolute;touch-action:none;user-select:none;width:16px;height:16px}
  .resize[data-edge*=n]{top:0}
  .resize[data-edge*=s]{bottom:0}
  .resize[data-edge*=w]{left:0}
  .resize[data-edge*=e]{right:0}
  .resize:is([data-edge=n],[data-edge=s]){left:16px;right:16px;width:auto;height:6px;cursor:ns-resize}
  .resize:is([data-edge=w],[data-edge=e]){top:16px;bottom:16px;height:auto;width:5px;cursor:ew-resize}
  .resize:is([data-edge=ne],[data-edge=sw]){cursor:nesw-resize}
  .resize:is([data-edge=nw],[data-edge=se]){cursor:nwse-resize}
  .resize[data-edge=sw]::before{content:"";position:absolute;inset:0;opacity:.65;
   background:linear-gradient(45deg,transparent 38%,#57789f 38% 44%,transparent 44% 54%,#57789f 54% 60%,transparent 60%)}
  .resize:is(:hover,.dragging){background-color:#3370bc30}
  #foldDock{display:grid;place-items:center;border:0;background:#eef2f7;color:#28405c;width:28px;height:28px;padding:0}
  #foldDock:hover{background:#d8e4f5}
  #foldDock::before{content:"";width:8px;height:8px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(2px) rotate(225deg)}
  #foldDock[aria-expanded=false]::before{transform:translateY(-2px) rotate(45deg)}
  .surface.folded>:not(header),.surface.folded~.resize,.folded #reset{display:none!important}
  .folded header{height:100%;padding-block:0}
  #foldStatus{display:none;color:var(--blue);font-size:12px;white-space:nowrap}
  .folded #foldStatus:not(:empty){display:inline}
  @container (max-width:330px){
   header{padding-inline:9px}
   header .brand{gap:5px;font-size:15px}
   header .mark{display:none}
  }
  header{cursor:grab;touch-action:none;user-select:none}
  header.dragging{cursor:grabbing}
  header:focus-visible{outline:2px solid #7eacea;outline-offset:-3px}
  header .brand:first-child::before{content:"";width:10px;height:16px;
    background:radial-gradient(circle,#889db6 1.4px,transparent 1.6px) 0 0/5px 5px}
  header:hover .brand:first-child::before{background-image:radial-gradient(circle,var(--blue) 1.4px,transparent 1.6px)}
  #thinking{display:flex;align-items:center;gap:10px;color:var(--blue);font-weight:600;margin:0 0 15px;min-height:26px}
  .pulse{display:flex;align-items:center;gap:4px;height:20px}
  .pulse i{width:6px;height:6px;border-radius:50%;background:#3370bc}
  #elapsed{font-variant-numeric:tabular-nums;color:var(--blue)}
  .answer{white-space:normal;line-height:1.65}
  .answer :is(p,h2,h3,h4,h5,h6,ul,ol,blockquote,pre,.md-table){margin:6px 0 10px}
  .answer :is(h2,h3,h4,h5,h6){line-height:1.4;font-size:15px;color:#17385f}
  .answer h2{font-size:17px}
  .answer :is(ul,ol){padding-left:22px}
  .answer li+li{margin-top:4px}
  .answer a{color:#1257a6;text-decoration:underline;text-underline-offset:2px}
  .answer blockquote{padding:1px 10px;border-left:3px solid #9fb9db;color:#47607e}
  .answer code{font:13px/1.55 Consolas,monospace;border-radius:4px;background:#eaf0f7;padding:1px 4px}
  .answer pre{white-space:pre;overflow:auto;border-radius:7px;background:#edf2f8;padding:9px}
  .answer pre code{background:none;padding:0}
  .answer .md-table{overflow:auto}
  .answer table{border-collapse:collapse;font-size:13px;min-width:100%}
  .answer :is(td,th){border:1px solid var(--line);padding:5px 8px;min-width:62px;text-align:left}
  .answer th{background:#edf3fa}
  .trace{margin:0 0 12px;color:#4d6481;font-size:13px}
  .trace summary,#queue summary{cursor:pointer;color:var(--blue);font-weight:600}
  .trace ol{list-style:none;margin:6px 0 0;padding:0 0 0 12px;border-left:2px solid #ccdbef}
  .trace li{display:flex;gap:8px;align-items:baseline;margin:4px 0;overflow-wrap:anywhere}
  .trace time{flex:none;font-size:11px;font-variant-numeric:tabular-nums;color:var(--dim)}
  .trace li[data-state=running]{color:var(--blue)}
  .trace li[data-state=failed]{color:#963e24}
  #queue{background:#f0f5fc;border-radius:7px;padding:5px 9px;font-size:12px;margin-bottom:7px;max-height:22cqh;overflow:auto}
  #queue summary{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  #queue li{display:flex;align-items:center;gap:5px}
  #queue ol{margin:4px 0 0;padding:0}
  #queue li span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #queue button{font-size:12px;padding:2px 6px}
  #enqueue{padding:6px 9px;white-space:nowrap}
  .actions:has(#enqueue:not([hidden])) #hint{display:none}
  .actions #send.stop{padding-inline:9px}
  @container (max-width:360px){.actions #elapsed{font-size:11px}.actions:has(#enqueue:not([hidden])) #attach{font-size:0}}
  #composer.busy{position:relative}
  #composer.busy::before{content:"";position:absolute;inset:-1px 0 auto;height:2px;pointer-events:none;
    background:linear-gradient(90deg,transparent,#74b2fb,#2869bb,transparent) no-repeat;
    background-size:38% 100%;background-position:50% 0}
  @media(prefers-reduced-motion:no-preference){
   .pulse i{animation:codex-pulse 1.35s ease-in-out infinite}
   .pulse i:nth-child(2){animation-delay:.14s}
   .pulse i:nth-child(3){animation-delay:.28s}
   #composer.busy::before{animation:codex-sweep 2.6s ease-in-out infinite}
  }
  @keyframes codex-pulse{
   0%,50%,100%{opacity:.4;transform:translateY(1px)}
   25%{opacity:1;transform:translateY(-3px)}
  }
  @keyframes codex-sweep{from{background-position:-62% 0}to{background-position:162% 0}}
 `)
 root.adoptedStyleSheets=[style,approvalStyle,activityStyle]
 let node=document.createElement('div')
 node.className='surface'
 node.setAttribute('role','complementary')
 node.setAttribute('aria-label','Codex 协作')
 root.append(node)
 const template=[
 [
  "header",
  {"tabindex":"0","title":"拖动标题栏移动，拖动边框缩放，双击标题栏复位","aria-label":"方向键移动面板，Alt 加方向键调整大小，Home 键复位"}
 ],
 [
  "div",
  {
   "class": "brand"
  }
 ],
 [
  "span",
  {
   "class": "mark"
  }
 ],
 ">_",
 null,
 [
  "strong",
  {}
 ],
 "Codex 协作",
 null,
 null,
 [
  "div",
  {
   "class": "brand"
  }
 ],
 [
  "button",
  {
   "id": "reset",
   "class": "plain",
   "title": "清空当前文件的本地会话，其他文件不受影响"
  }
 ],
 "新对话",
 null,
 ["span",{"id":"foldStatus","role":"status"}],
 null,
 ["button",{"id":"foldDock","title":"折叠面板","aria-label":"折叠面板","aria-expanded":"true"}],
 null,
 [
  "button",
  {
   "id": "hideDock",
   "title": "隐藏面板",
   "aria-label": "隐藏面板"
  }
 ],
 "×",
 null,
 null,
 null,
 [
  "div",
  {
   "class": "state"
  }
 ],
 [
  "button",
  {
   "id": "status",
   "title": "点击重新检测本机连接"
  }
 ],
 "连接中…",
 null,
 [
  "span",
  {}
 ],
 "本机 CLI · "+chrome.runtime.getManifest().version,
 null,
 null,
 ["div",{"class":"binding","aria-live":"polite"}],
 ["span",{"id":"fileName"}],"正在识别文件…",null,
 ["span",{"id":"fileState"}],"",null,
 null,
 [
  "main",
  {
   "id": "feed",
   "aria-live": "polite"
  }
 ],
 [
  "div",
  {
   "id": "welcome"
  }
 ],
 [
  "h1",
  {}
 ],
 "一起改这张图",
 null,
 [
  "p",
  {}
 ],
 "在 draw.io 打开本地文件，选中图形后提出要求。可在输入框上方选择修改的确认方式。",
 null,
 [
  "button",
  {
   "class": "example"
  }
 ],
 "统一选中模块的字号和配色",
 null,
 [
  "button",
  {
   "class": "example"
  }
 ],
 "把选中的模块水平等距排列",
 null,
 [
  "button",
  {
   "class": "example"
  }
 ],
 "解释选中模块之间的关系",
 null,
 null,
 ["div",{"id":"thinking","hidden":""}],
 ["span",{"class":"pulse","aria-hidden":"true"}],
 ["i",{}],null,["i",{}],null,["i",{}],null,
 null,
 ["span",{"id":"phase"}],null,
 null,
 null,
 [
  "div",
  {
   "id": "message",
   "hidden": "",
   "role": "alert"
  }
 ],
 null,
 [
  "div",
  {
   "id": "composer"
  }
 ],
 [
  "div",
  {
   "class": "tools"
  }
 ],
 [
  "div",
  {
   "class": "tabs"
  }
 ],
 [
  "button",
  {
   "id": "edit",
   "aria-pressed": "true"
  }
 ],
 "修改",
 null,
 [
  "button",
  {
   "id": "ask",
   "aria-pressed": "false"
  }
 ],
 "提问",
 null,
 null,
 ["button",{"id":"visual","type":"button","role":"switch","aria-checked":"false","aria-label":"发送时附带修改前的高清图","title":"首次请求附带当前范围的原图。修改后的预览会自动提交视觉复查。"}],["i",{"aria-hidden":"true"}],null,"高清图",null,
 [
  "select",
  {
   "id": "scope",
   "aria-label": "发送范围"
  }
 ],
 [
  "option",
  {
   "value": "selection"
  }
 ],
 "仅选中图形",
 null,
 [
  "option",
  {
   "value": "page"
  }
 ],
 "当前页",
 null,
 null,
 null,
 ["div",{"id":"approval"}],
 ["div",{"class":"tabs","role":"group","aria-label":"修改确认方式","aria-describedby":"approvalHint"}],
 ["button",{"type":"button","data-approval":"manual","aria-pressed":"true"}],"手动确认",null,
 ["button",{"type":"button","data-approval":"smart","aria-pressed":"false"}],"智能确认",null,
 ["button",{"type":"button","data-approval":"auto","aria-pressed":"false"}],"完全自动",null,
 null,
 ["span",{"id":"approvalHint","aria-live":"polite"}],"每批修改都需要你确认。",null,
 null,
 ["details",{"id":"queue","hidden":""}],
 ["summary",{"id":"queueTitle"}],null,
 ["button",{"type":"button","id":"resumeQueue","hidden":""}],"继续发送",null,
 ["ol",{"id":"queueItems"}],null,
 null,
 ["div",{"class":"box"}],
 ["div",{"id":"images","role":"list","aria-label":"本次发送的参考图"}],null,
 ["input",{"id":"picker","type":"file","accept":"image/png,image/jpeg,image/webp,image/svg+xml,.svg","multiple":"","hidden":""}],null,
 [
  "textarea",
  {
   "id": "input",
   "maxlength": "4000",
   "rows": "3",
   "aria-label": "输入要求",
   "placeholder": "描述你想做的修改…"
  }
 ],
 null,
 [
  "div",
  {
   "class": "actions"
  }
 ],
 ["button",{"type":"button","id":"attach","title":"选择图片，也可粘贴或拖入，最多 4 张","aria-label":"添加图片"}],"图片",null,
 ["div",{"id":"inference","hidden":""}],
 ["select",{"id":"model","aria-label":"推理模型","title":"推理模型"}],null,
 ["select",{"id":"effort","aria-label":"推理强度（effort）","title":"推理强度（effort）"}],null,
 null,
 [
  "span",
  {
   "id": "hint"
  }
 ],
 "Ctrl + Enter 发送",
 null,
 ["span",{"id":"elapsed","role":"timer","hidden":""}],null,
 ["button",{"type":"button","id":"enqueue","class":"primary","hidden":"","title":"排队，上一条结束后自动发送"}],"排队 ↑",null,
 [
  "button",
  {
   "id": "send",
   "title": "Ctrl + Enter 发送",
   "class": "primary"
  }
 ],
 "发送 ↑",
 null,
 null,
 ["input",{"id":"customModel","type":"text","hidden":"","maxlength":"96","aria-label":"自定义模型 ID","placeholder":"输入本机 Codex 支持的模型 ID","autocomplete":"off","spellcheck":"false"}],null,
 null,
 [
  "div",
  {
   "class": "foot"
  }
 ],
 "修改会提交范围内的预览图做视觉复查。可联网搜索、只读参考本机文件。应用后按 Ctrl + S 保存。",
 null,
 null
]
 for(const el of template){
  if(el===null)node=node.parentNode
  else if(typeof el==='string')node.append(document.createTextNode(el))
  else{
   const child=document.createElement(el[0])
   for(const [name,value] of Object.entries(el[1]))child.setAttribute(name,value)
   node.append(child);node=child
  }
 }
}
