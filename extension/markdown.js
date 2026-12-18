'use strict'
// Consume tokens only. Never put model HTML into the editor or load remote images.
function renderMarkdown(container,source){
 const element=(p,tag)=>{const el=document.createElement(tag);p.append(el);return el}
 function render(p,tokens,depth=0){
  if(depth>40)throw Error('Nested markdown')
  for(const t of tokens){
   const children=el=>t.tokens?render(el,t.tokens,depth+1):el.append(t.text||'')
   switch(t.type){
    case 'space':break
    case 'hr':case 'br':element(p,t.type);break
    case 'heading':children(element(p,'h'+Math.min(6,t.depth+1)));break
    case 'blockquote':case 'em':case 'strong':case 'del':children(element(p,t.type));break
    case 'paragraph':children(element(p,'p'));break
    case 'code':element(element(p,'pre'),'code').textContent=t.text;break
    case 'codespan':element(p,'code').textContent=t.text;break
    case 'list':{
     const list=element(p,t.ordered?'ol':'ul')
     if(t.ordered)list.start=t.start
     for(const item of t.items){
      const li=element(list,'li')
      if(item.task)li.append(item.checked?'☑ ':'☐ ')
      render(li,item.tokens,depth+1)
     }
     break
    }
    case 'table':{
     const wrap=element(p,'div');wrap.className='md-table'
     const table=element(wrap,'table')
     function row(parent,cells,tag){
      const tr=element(parent,'tr')
      cells.forEach((cell,i)=>{
       const td=element(tr,tag)
       if(t.align[i])td.style.textAlign=t.align[i]
       render(td,cell.tokens,depth+1)
      })
     }
     row(element(table,'thead'),t.header,'th')
     const body=element(table,'tbody')
     for(const cells of t.rows)row(body,cells,'td')
     break
    }
    case 'link':case 'image':{
     let url
     try{url=new URL(t.href)}catch{}
     if(!url||!['https:','http:'].includes(url.protocol)||url.username||url.password){children(p);break}
     const a=element(p,'a')
     a.href=url.href;a.title=url.href;a.target='_blank';a.rel='noopener noreferrer'
     children(a)
     if(!a.textContent)a.textContent=url.hostname
     break
    }
    case 'text':children(p);break
    case 'checkbox':break
    default:p.append(t.text??t.raw??'')
   }
  }
 }
 try{render(container,marked.lexer(source,{gfm:true,breaks:true}))}
 catch{container.textContent=source}
}
