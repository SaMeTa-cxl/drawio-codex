'use strict';
// Local static DOM, constructed without iframe, remote assets or HTML parsing.
function renderCodexPanel(root){
 const style=new CSSStyleSheet()
 style.replaceSync(".surface{color-scheme:light;text-align:left;direction:ltr;font:14px/1.6 \"Segoe UI\",\"Microsoft YaHei\",sans-serif;color:#1c2c41;background:#fbfcfe;--blue:#194e95;--line:#dce3eb;--dim:#617187}*{box-sizing:border-box}.surface{margin:0;display:flex;flex-direction:column;height:100%;overflow:hidden}button,textarea,select{font:inherit;color:inherit}button,select{cursor:pointer;border-radius:8px;background:#fff;border:1px solid var(--line);padding:6px 12px}button:hover,select:hover{border-color:#9db6db;background:#f0f6ff}button:disabled,select:disabled{opacity:.55;cursor:default}button:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid #7eacea}header,.state,.brand,.actions,.tools,.reviewActions{display:flex;align-items:center;justify-content:space-between;gap:8px}header{padding:17px 16px 8px;background:#fff}.brand{font-size:17px}.plain,#status{border:0;padding:4px;background:none;color:var(--blue);font-size:13px}.state{padding:0 17px 12px;border-bottom:1px solid var(--line);background:#fff}#status,.state,.foot,.actions span,.counter{font-size:12px;color:var(--dim)}#status{padding:0}#status:before{content:'';display:inline-block;background:#c08935;width:7px;height:7px;border-radius:50%;margin-right:7px;vertical-align:1px}#status.ok:before{background:#219370}main{min-height:0;overflow:auto;flex:1;padding:16px;scrollbar-width:thin}#welcome{margin:clamp(5px,8vh,88px) 0 18px}h1{font-size:20px;letter-spacing:.3px;margin:0 0 6px}p{margin:0 0 18px;color:var(--dim)}.example{width:100%;text-align:left;margin:4px 0;padding:10px 12px;font-size:13px}.example:after{content:'↗';float:right;color:var(--dim)}.bubble{margin:0 0 15px;white-space:pre-wrap;overflow-wrap:anywhere}.mine{background:#e7f0fe;padding:10px 14px;border-radius:14px 14px 2px 14px;width:fit-content;max-width:93%;margin-left:auto}.answer:before{content:'Codex';display:block;color:var(--blue);font-weight:650;margin-bottom:5px}.note{color:var(--dim);font-size:13px}.review{margin-bottom:13px;background:white;border:1px solid #b5c9e5;border-radius:10px;overflow:hidden}.review b{display:block;padding:10px 12px;background:#eef5ff;color:var(--blue)}.review ol{margin:0;padding:8px 12px 8px 31px;max-height:33vh;overflow:auto;overflow-wrap:anywhere;font-size:13px}.review li{padding:4px 0}.review li::marker{color:var(--dim)}.reviewActions{padding:10px;border-top:1px solid var(--line)}.primary,.primary:hover{color:white;background:var(--blue);border-color:var(--blue);font-weight:600}.primary:hover{filter:brightness(1.1)}#message{font-size:13px;color:#843f18;background:#fff4e9;padding:10px 16px;white-space:pre-line;overflow-wrap:anywhere;max-height:120px;overflow:auto}#composer{padding:11px 14px 13px;background:white;border-top:1px solid var(--line)}.tools{margin-bottom:10px}.tabs{border-radius:8px;background:#eef2f7;padding:3px;display:flex;gap:2px}.tabs button{padding:4px 12px;border:0;background:none;color:var(--dim);font-size:13px}.tabs button[aria-pressed=true]{color:var(--blue);font-weight:bold;background:white;box-shadow:0 1px 2px #25365024;border-radius:6px}select{font-size:13px;padding:6px 7px}.box{border:1px solid #bccada;border-radius:12px;padding:10px}.box:focus-within{border-color:#346bb3}textarea{display:block;resize:vertical;border:none;width:100%;background:transparent;min-height:48px;max-height:23vh;outline:none!important;padding:0 1px}.actions{margin-top:7px}.actions button{font-size:13px;padding:6px 15px}.foot{margin-top:8px;line-height:1.55}#send.stop{background:#fff;color:#9c402a;border-color:#dba693}\n@media(max-height:580px){.foot{display:none}header{padding-top:8px}#welcome{margin:0}textarea{height:55px}}\r\n\n#hideDock{border:0;background:#eef2f7;color:#28405c;font:22px/26px sans-serif;width:28px;height:28px;padding:0}#hideDock:hover{background:#d8e4f5}\n\n[hidden]{display:none!important}.mark{font:700 16px/29px monospace;background:#194e95;color:white;width:30px;text-align:center;border-radius:8px}.state span{font-size:11px}")
 const approvalStyle=new CSSStyleSheet()
 approvalStyle.replaceSync(`
  #approval{margin:0 0 10px}
  #approval .tabs button{flex:1;padding:4px 0;white-space:nowrap}
  #approvalHint{display:block;color:var(--dim);font-size:12px;margin-top:4px}
  #approval[data-mode="auto"] #approvalHint{color:#94440c}
  #approval[data-mode="auto"] button[aria-pressed=true]{color:#94440c}
  .binding{display:flex;gap:8px;align-items:center;padding:7px 16px;background:#f0f5fc;color:#284665;font-size:12px;border-bottom:1px solid var(--line)}
  #fileName{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;font-weight:600}
  #fileState{color:var(--dim);white-space:nowrap}
  @media(max-height:580px){#approval{margin-bottom:5px}#composer{padding-top:6px}.tools{margin-bottom:5px}}
 `)
 root.adoptedStyleSheets=[style,approvalStyle]
 let node=document.createElement('div')
 node.className='surface'
 node.setAttribute('role','complementary')
 node.setAttribute('aria-label','Codex 协作')
 root.append(node)
 const template=[
 [
  "header",
  {}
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
 [
  "button",
  {
   "id": "hideDock",
   "title": "收起面板",
   "aria-label": "收起面板"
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
 ["div",{"class":"box"}],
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
 [
  "span",
  {
   "id": "hint"
  }
 ],
 "Ctrl + Enter 发送",
 null,
 [
  "button",
  {
   "id": "send",
   "class": "primary"
  }
 ],
 "发送 ↑",
 null,
 null,
 null,
 [
  "div",
  {
   "class": "foot"
  }
 ],
 "发送时会提交范围内的文字、布局、样式和本页对话上下文。应用后按 Ctrl + S 保存。",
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
