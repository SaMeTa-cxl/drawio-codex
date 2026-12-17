const {spawn}=require('node:child_process'),assert=require('node:assert/strict')
const child=spawn('host/DrawioCodexHost.exe',['chrome-extension://lbkiejjaagdhinokgbjkdcfikoomgjpe/'],{stdio:'pipe',windowsHide:true})
function send(m){
 const data=Buffer.from(JSON.stringify(m)),n=Buffer.alloc(4)
 n.writeUInt32LE(data.length);child.stdin.write(Buffer.concat([n,data]))
}
let r=Buffer.alloc(0),done=false
child.stdout.on('data',v=>{
 r=Buffer.concat([r,v])
 while(r.length>=4&&r.length>=r.readUInt32LE(0)+4){
  const end=4+r.readUInt32LE(0),m=JSON.parse(r.subarray(4,end));r=r.subarray(end)
  assert.ok(!m.error,m.error)
  if(m.ready)send({type:'ask',mode:'edit',scope:'selection',prompt:'把标题改成联合调度器，只改文字。',cells:[{id:'demo1',text:'标题',type:'node',width:250,height:50}]})
  else{assert.equal(m.changes?.[0]?.text,'联合调度器');done=true;child.stdin.end();console.log('PASS: native Codex edit')}
 }
})
child.on('exit',code=>{assert.equal(code,0);assert.ok(done)})
send({type:'ping'})
