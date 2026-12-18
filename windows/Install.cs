using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Diagnostics;
using Microsoft.Win32;

internal static class Install {
    internal const string Name="local.drawio.codex";
    internal static readonly string[] Browsers={@"Software\Microsoft\Edge\NativeMessagingHosts\"+Name,@"Software\Google\Chrome\NativeMessagingHosts\"+Name};
    internal static readonly string[] Web={"manifest.json","panel.js","worker.js","view.js","menu.js","marked.umd.js","markdown.js"};
    internal static readonly string[] Native={"schema.json","instructions.txt","DrawioCodexHost.exe"};
    internal static string Root=Path.Combine(Cli.Local,"DrawioCodex");
    internal static bool Source;
    internal static string Host {get{return Path.Combine(Root,"host");}}
    internal static string Extension {get{return Path.Combine(Root,"extension");}}
    internal static string Manifest {get{return Path.Combine(Host,Name+".json");}}
    internal static string Config {get{return Path.Combine(Host,"launcher.json");}}
    internal static string Exe {get{return Path.Combine(Host,Native[2]);}}
    internal static bool Same(string a,string b){return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
    internal static string Registered(string key){
        using(var k=Registry.CurrentUser.OpenSubKey(key))return k==null?null:k.GetValue("") as string;
    }
    internal static byte[] Resource(string name){
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(name)){
            if(stream==null)throw new ApplicationException("安装文件不完整，请重新获取安装程序。");
            using(var buf=new MemoryStream()){stream.CopyTo(buf);return buf.ToArray();}
        }
    }
    internal static void Init(bool source){
        if(source){
            string dir=Path.GetFullPath(Path.Combine(Cli.Base,".."));
            if(!File.Exists(Path.Combine(dir,"windows","Install.cs")))throw new ApplicationException("请从项目的 dist 目录运行开发安装。");
            Root=dir;Source=true;
        }else{
            // Only recognize an existing source installation next to this project's own build.
            string local=Path.GetFullPath(Path.Combine(Cli.Base,".."));
            if(File.Exists(Path.Combine(local,"windows","Install.cs")) &&
               Array.Exists(Browsers,k=>Same(Registered(k),Path.Combine(local,"host",Name+".json")))){
                Root=local;Source=true;
            }
        }
    }
    internal static bool RequiresCenter(){
        if(Cli.Managed)return true;
        if(!File.Exists(Config))return false;
        try{return Object.Equals(Cli.Parse(File.ReadAllText(Config))["managed"],true);}
        catch{throw new ApplicationException("启动器设置无法读取，请先修复本机配置。");}
    }
    internal static string Find(){
        try{
            string stored=Cli.Text(Cli.Parse(File.ReadAllText(Config)),"launcher");
            if(Cli.Supported(stored)&&(!RequiresCenter()||Cli.CenterScript(stored)))return stored;
        }catch{}
        return Cli.SelectLauncher(Cli.Folders(),RequiresCenter());
    }
    internal static void CheckOwnership(){
        foreach(string key in Browsers){
            string entry=Registered(key);
            if(entry!=null&&!Same(entry,Manifest))
                throw new ApplicationException("这台电脑已在其他目录注册了本插件。请从原目录升级或卸载后再安装。");
        }
        if(!Source && Directory.Exists(Root) && Directory.GetFileSystemEntries(Root).Length!=0 && !File.Exists(Config))
            throw new ApplicationException("安装目录中已有其他文件。请先检查 "+Root+"。");
    }
    static void TestHost(){
        var start=new ProcessStartInfo(Exe,Cli.Origin);
        start.WorkingDirectory=Host;start.UseShellExecute=false;start.CreateNoWindow=true;
        start.RedirectStandardInput=start.RedirectStandardOutput=true;
        using(var p=Process.Start(start)){
            var w=new BinaryWriter(p.StandardInput.BaseStream);
            var bytes=Cli.Utf8.GetBytes("{\"type\":\"ping\"}");w.Write(bytes.Length);w.Write(bytes);w.Flush();
            p.StandardInput.Close();
            if(!p.WaitForExit(10000)){Cli.Stop(p);throw new ApplicationException("本机连接自检超时。");}
            var reader=new BinaryReader(p.StandardOutput.BaseStream);
            int n=reader.ReadInt32();
            if(n<1||n>4096)throw new ApplicationException("本机连接自检失败。");
            var result=Cli.Parse(Cli.Utf8.GetString(reader.ReadBytes(n)));
            if(!result.ContainsKey("ready")||!Object.Equals(result["ready"],true))
                throw new ApplicationException(Cli.Text(result,"error")??"本机连接自检失败。");
        }
    }
    internal static void Run(string file){
        CheckOwnership();
        bool managed=RequiresCenter()||Cli.CenterScript(file);
        Cli.Probe(file,Cli.Base,managed,true);
        Directory.CreateDirectory(Host);Directory.CreateDirectory(Extension);
        var files=new Dictionary<string,byte[]>();
        if(!Source)foreach(string leaf in Web)files[Path.Combine(Extension,leaf)]=Resource(leaf);
        foreach(string leaf in Native)files[Path.Combine(Host,leaf)]=Resource(leaf);
        files[Config]=Cli.Utf8.GetBytes(Cli.Json(new{launcher=file,managed=managed}));
        files[Manifest]=Cli.Utf8.GetBytes(Cli.Json(new{name=Name,description="Local Codex for draw.io",path=Exe,type="stdio",allowed_origins=new[]{Cli.Origin}}));
        var before=new Dictionary<string,byte[]>();
        var added=new List<string>();
        try{
            foreach(var pair in files){
                byte[] prev=File.Exists(pair.Key)?File.ReadAllBytes(pair.Key):null;
                if(prev!=null&&System.Linq.Enumerable.SequenceEqual(prev,pair.Value))continue;
                if(Source&&prev!=null&&(pair.Key.EndsWith("schema.json")||pair.Key.EndsWith("instructions.txt")))
                    throw new ApplicationException("项目源码已更新，请先重新构建安装程序。");
                before.Add(pair.Key,prev);
                File.WriteAllBytes(pair.Key,pair.Value);
            }
            TestHost();
            foreach(string key in Browsers){
                if(Same(Registered(key),Manifest))continue;
                using(var k=Registry.CurrentUser.CreateSubKey(key)){k.SetValue("",Manifest);added.Add(key);}
            }
        }catch{
            foreach(string key in added)Unregister(key);
            foreach(var pair in before){
                try{if(pair.Value==null)File.Delete(pair.Key);else File.WriteAllBytes(pair.Key,pair.Value);}catch(IOException){}
            }
            throw;
        }
    }
    static void Unregister(string key){
        if(!Same(Registered(key),Manifest))return;
        bool empty;
        using(var k=Registry.CurrentUser.OpenSubKey(key,true)){
            k.DeleteValue("",false);empty=k.ValueCount==0&&k.SubKeyCount==0;
        }
        if(empty)Registry.CurrentUser.DeleteSubKey(key,false);
    }
    internal static void Remove(){
        CheckOwnership();
        if(File.Exists(Exe)){
            using(var f=File.Open(Exe,FileMode.Open,FileAccess.ReadWrite,FileShare.None)){}
        }
        foreach(string key in Browsers)Unregister(key);
        if(!File.Exists(Config))return;
        File.Delete(Manifest);File.Delete(Exe);
        if(!Source){
            foreach(string f in Web)File.Delete(Path.Combine(Extension,f));
            foreach(string f in Native)File.Delete(Path.Combine(Host,f));
        }
        File.Delete(Config);
        if(!Source)foreach(string dir in new[]{Extension,Host,Root})
            if(Directory.Exists(dir)&&Directory.GetFileSystemEntries(dir).Length==0)Directory.Delete(dir);
    }
}
