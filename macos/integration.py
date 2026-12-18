"""Exercise the actual portable installer/host with a synthetic CLI in an isolated home."""
import os, sys, json, subprocess, struct, tempfile, time, select
from pathlib import Path
app=Path(sys.argv[1])
origin='chrome-extension://lbkiejjaagdhinokgbjkdcfikoomgjpe/'
# WSL's Windows drive cannot represent POSIX file permissions. Use a RAM-only
# home for this fixture there so the 0600 assertions remain meaningful.
fixture_dir='/dev/shm' if 'microsoft' in os.uname().release.lower() else app.parent
with tempfile.TemporaryDirectory(prefix='模拟 Mac & ',dir=fixture_dir) as tmp:
    home=Path(tmp)
    env=dict(HOME=tmp,PATH='/usr/bin:/bin',LANG='C.UTF-8')
    base=home/'Library'/'Application Support'
    root=base/'DrawioCodex'
    host=root/'drawio-codex-host'
    cli=home/'.local/bin/codex'
    cli.parent.mkdir(parents=True)
    cli.write_text("""#!/usr/bin/python3
import sys,os,json,time
from pathlib import Path
args=sys.argv[1:]
if args==['--version']:print('codex-cli fixture');sys.exit(0)
if args==['login','status']:sys.exit(int((Path.home()/'deny').exists()))
assert args[0]=='exec' and '--ephemeral' in args and 'read-only' in args
assert args[-3:]==['--output-schema','schema.json','-'] and Path('schema.json').exists()
data=json.loads(sys.stdin.read().strip().splitlines()[-1])
assert data['diagram'][0]['id']=='foo'
if data['request']=='review':
    assert data['mode']=='视觉复查' and data['firstImageIsDiagram']
if data['request']=='images':
    assert args[1:5]==['--model','gpt-test','-c','model_reasoning_effort=high']
    paths=[Path(args[i+1]) for i,arg in enumerate(args) if arg=='--image']
    assert len(paths)==2 and data['firstImageIsDiagram'] and 'images' not in data and 'iVBOR' not in str(data)
    assert paths[0].read_bytes().startswith(bytes.fromhex('89504e470d0a1a0a'))
    assert paths[1].read_bytes().startswith(bytes.fromhex('ffd8ff'))
    assert all(p.stat().st_mode&0o077==0 for p in paths)
    (Path.home()/'temp-path').write_text(str(paths[0].parent))
if data['request']=='wait':time.sleep(30)
if data['request']=='progress':
    for item in [dict(type='reasoning',text='ignore'),dict(type='agent_message',text='正在读取文件'),dict(type='command_execution',command='cat private',exit_code=0)]:
        print(json.dumps({'type':'item.completed','item':item}),flush=True)
reply={'reply':data['request'],'changes':[{'op':'rename','id':'foo','text':'联合调度器'}]}
print(json.dumps({'type':'item.completed','item':{'type':'agent_message','text':json.dumps(reply)}}))
""",encoding='utf8')
    cli.chmod(0o700)
    def run(*args,ok=True):
        p=subprocess.run([app,*args],env=env,capture_output=True,timeout=20)
        assert (p.returncode==0)==ok,(p.returncode,p.stderr)
    (home/'deny').touch()
    run('--install',ok=False)
    assert not host.exists()
    (home/'deny').unlink()
    run('--install')
    run('--install')
    run('--check')
    files=list(base.glob('**/NativeMessagingHosts/local.drawio.codex.json'))
    assert len(files)==2 and all(json.loads(f.read_text())['allowed_origins']==[origin] for f in files)
    assert all(json.loads(f.read_text())['path']==str(host) for f in files)
    assert (root/'launcher.json').stat().st_mode&0o077==0
    assert subprocess.run([host,'chrome-extension://invalid/'],env=env,timeout=3).returncode!=0
    print('PASS fresh install, repair, failed login, native ping, registrations and origin')
    p=subprocess.Popen([host,origin],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,bufsize=0)
    def exchange(**m):
        b=json.dumps(m,ensure_ascii=False).encode()
        p.stdin.write(struct.pack('<I',len(b))+b)
        if m.get('prompt')=='wait':return
        return receive()
    def receive():
        assert select.select([p.stdout],[],[],6)[0]
        n=struct.unpack('<I',p.stdout.read(4))[0]
        return json.loads(p.stdout.read(n))
    cache=home/'.codex'/'models_cache.json'
    cache.parent.mkdir(exist_ok=True)
    cache.write_text(json.dumps({'models':[{'slug':'gpt-test','visibility':'list','supported_reasoning_levels':[{'effort':'high'}]},{'slug':'other','visibility':'hide'}]}))
    hello=exchange(type='ping',capabilities=True)
    assert hello['ready'] and hello['imageInput'] and hello['diagramImage'] and hello['visualReview'] and hello['models']==[{'slug':'gpt-test','levels':['high']}]
    import base64
    images=[base64.b64encode(bytes.fromhex(prefix)+bytes(260000)).decode() for prefix in ['89504e470d0a1a0a','ffd8ff']]
    call=dict(type='ask',mode='ask',cells=[{'id':'foo'}],prompt='images',model='gpt-test',effort='high',diagramImage=images[0],images=images[1:])
    assert exchange(**call)['reply']=='images'
    assert exchange(**(call|dict(mode='edit',prompt='review',visualReview=True)))['reply']=='review'
    assert not Path((home/'temp-path').read_text()).exists()
    for invalid in [dict(model='a & test'),dict(effort='high --help'),dict(images=['bad']),dict(images=images*3)]:
        assert 'error' in exchange(**(call|invalid))
    print('PASS model catalogue, overrides, two images, cleanup and validation')
    def query(mode,prompt):
        return exchange(type='ask',mode=mode,cells=[{'id':'foo'}],prompt=prompt)
    q='测试中文 "demo" $(echo not-run)'
    assert query('ask',q)==dict(reply=q,changes=[])
    assert query('edit',q)['changes'][0]['text']=='联合调度器'
    query('edit','wait');time.sleep(.15)
    assert exchange(type='cancel')['cancelled']
    assert query('ask','hello')['reply']=='hello'
    first=exchange(type='ask',mode='ask',cells=[{'id':'foo'}],prompt='progress',progress=True)
    assert first['progress']['text']=='正在读取文件'
    activity=receive()
    assert activity['progress']['kind']=='file' and 'private' not in str(activity)
    assert receive()['reply']=='progress'
    p.stdin.close();assert p.wait(3)==0
    print('PASS UTF-8 stdin, ask/edit separation, cancellation and reconnect')
    old=files[0].read_bytes()
    files[0].write_text('{"name":"other"}')
    run('--install',ok=False);run('--uninstall',ok=False)
    assert files[0].read_text()=='{"name":"other"}'
    files[0].write_bytes(old)
    # Trigger an error after the new host/config have been staged.
    prior=host.read_bytes()
    before=(root/'launcher.json').read_bytes()
    blocked=root/'extension'/'worker.js'
    blocked.unlink();blocked.mkdir()
    run('--install',ok=False)
    assert host.read_bytes()==prior and (root/'launcher.json').read_bytes()==before
    blocked.rmdir();run('--install')
    unrelated=root/'keep.drawio';unrelated.write_text('keep')
    run('--uninstall')
    assert unrelated.read_text()=='keep' and not host.exists() and not any(f.exists() for f in files)
    print('PASS conflict handling, rollback and uninstall preserving unrelated files')
