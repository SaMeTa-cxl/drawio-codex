"""Build and verify the universal macOS installer using Go and Python stdlib."""
import os, plistlib, shutil, struct, subprocess, zipfile, json, stat
from pathlib import Path
here=Path(__file__).resolve().parent
root=here.parent
work=root/'build'/'mac'
stage=work/'src'
dest=root/'dist'/'DrawioCodex-macOS.zip'
dest.parent.mkdir(exist_ok=True)
stage.mkdir(parents=True,exist_ok=True)
if (stage/'assets').exists():
    assert (stage/'assets').resolve()==root/'build'/'mac'/'src'/'assets'
    shutil.rmtree(stage/'assets')
web=stage/'assets'/'extension'
web.mkdir(parents=True)
for path in [here/'go.mod',*here.glob('*.go')]:
    shutil.copyfile(path,stage/path.name)
for name in ['schema.json','instructions.txt']:
    shutil.copyfile(root/'host'/name,stage/'assets'/name)
for name in ['manifest.json','worker.js','panel.js','view.js','menu.js','marked.umd.js','markdown.js']:
    text=(root/'extension'/name).read_text(encoding='utf8')
    text=text.replace("DrawioCodex-Setup.exe","DrawioCodex 安装器").replace("Ctrl + ","⌘ + ")
    assert 'Setup.exe' not in text
    (web/name).write_text(text,encoding='utf8')
version=json.loads((web/'manifest.json').read_text(encoding='utf8'))['version']
def go(*args,**kw):
    subprocess.run(['go',*args],cwd=stage,env=dict(os.environ,CGO_ENABLED='0',GOTOOLCHAIN='local',GOPROXY='off',GOWORK='off')|kw,check=True)
go('test','-count=1','-v','.')
go('build','-trimpath','-buildvcs=false','-o',str(work/'test-installer'),'.')
subprocess.run(['python3',str(here/'integration.py'),str(work/'test-installer')],check=True)
slices=[]
for target,cpu in [('amd64',0x1000007),('arm64',0x100000c)]:
    out=work/('mac-'+target)
    go('build','-buildvcs=false','-ldflags=-s -w -buildid=','-o',str(out),'.',GOOS='darwin',GOARCH=target,GOFLAGS='-trimpath')
    data=out.read_bytes()
    magic,typ,sub,kind,n,sz=struct.unpack_from('<6I',data)
    assert (magic,typ,kind)==(0xfeedfacf,cpu,2)
    off=32;cmds=[]
    for _ in range(n):
        cmd,length=struct.unpack_from('<II',data,off)
        cmds.append(cmd)
        if cmd==0x1d:
            sig,size=struct.unpack_from('<II',data,off+8)
            assert data[sig:sig+4]==bytes.fromhex('fade0cc0') and sig+size<=len(data)
        off+=length
    assert off==32+sz and (target!='arm64' or 0x1d in cmds)
    slices.append((typ,sub,data))
fat=bytearray(struct.pack('>II',0xcafebabe,len(slices))+bytes(20*len(slices)))
for index,(typ,sub,data) in enumerate(slices):
    align=14
    fat+=bytes((-len(fat))%(1<<align))
    struct.pack_into('>5I',fat,8+index*20,typ,sub,len(fat),len(data),align)
    fat+=data
info=dict(CFBundleName='DrawioCodex',CFBundleDisplayName='DrawioCodex 安装器',CFBundleIdentifier='local.drawio.codex.setup',
    CFBundleExecutable='DrawioCodex',CFBundleVersion=version,CFBundleShortVersionString=version,CFBundlePackageType='APPL',
    LSMinimumSystemVersion='12.0',NSHighResolutionCapable=True,LSUIElement=True,CFBundleDevelopmentRegion='zh_CN',CFBundleInfoDictionaryVersion='6.0')
app='DrawioCodex.app/Contents/'
with zipfile.ZipFile(dest,'w') as z:
    for name,mode,blob in [('Info.plist',0o644,plistlib.dumps(info)),('MacOS/DrawioCodex',0o755,bytes(fat))]:
        item=zipfile.ZipInfo(app+name);item.create_system=3
        item.external_attr=(stat.S_IFREG|mode)<<16
        z.writestr(item,blob,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(dest) as z:
    assert z.testzip() is None
    name=app+'MacOS/'+plistlib.loads(z.read(app+'Info.plist'))['CFBundleExecutable']
    assert z.getinfo(name).external_attr>>16 & 0o111 == 0o111
    b=z.read(name)
    for i,(typ,sub,data) in enumerate(slices):
        cpu,st,offset,size,align=struct.unpack_from('>5I',b,8+i*20)
        assert (cpu,st)==(typ,sub) and offset%(1<<align)==0 and b[offset:offset+size]==data
    assert str(root).encode() not in b
print('PASS Universal app',version,'x86_64 + arm64',dest,dest.stat().st_size)
