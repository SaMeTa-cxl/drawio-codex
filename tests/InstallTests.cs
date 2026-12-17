using System;
using System.IO;
using Microsoft.Win32;
using System.Diagnostics;
using System.Reflection;
using System.Linq;
class InstallTests {
    static void Check(bool condition,string name){if(!condition)throw new Exception(name);Console.WriteLine("PASS "+name);}
    static void Main(){
        string id=Guid.NewGuid().ToString("N");
        string temp=Path.Combine(Cli.Base,"安装 测试 & "+id);
        Install.Root=temp;
        for(int i=0;i<2;i++)Install.Browsers[i]=@"Software\DrawioCodexTests-"+id+"-"+i;
        string folder=Path.Combine(Cli.Base,"fixtures-"+id);
        Directory.CreateDirectory(folder);
        foreach(string ext in new[]{"cmd","exe","ps1","bat"}){
            string fake=Path.Combine(folder,"codex."+ext);
            File.WriteAllText(fake,"test fixture, never launched");
            Check(Cli.SelectLauncher(new[]{folder},false)==fake,"plain launcher discovery "+ext);
            Check(Cli.SelectLauncher(new[]{folder},true)=="","managed mode rejects plain "+ext);
            File.Delete(fake);
        }
        Directory.Delete(folder);
        var cli=Cli.Discover();
        Check(Cli.Supported(cli),"launcher discovery");
        Check(!Cli.Managed||Cli.CenterScript(cli),"managed launcher preserved");
        Check(!Cli.Supported(Path.Combine(Cli.Base,"random.exe")),"reject unrelated executable");
        try{
            Install.Run(cli);
            Check(Install.Browsers.All(k=>Install.Registered(k)==Install.Manifest),"fresh setup and registration");
            Check(Install.Web.All(f=>File.ReadAllBytes(Path.Combine(Install.Extension,f)).SequenceEqual(Install.Resource(f))),"all bundled web resources");
            Check(Cli.Text(Cli.Parse(File.ReadAllText(Install.Manifest)),"path")==Install.Exe,"host path contains spaces, non-ASCII and ampersand");
            var psi=new ProcessStartInfo(Install.Exe,"chrome-extension://invalid/");
            psi.UseShellExecute=false;psi.CreateNoWindow=true;
            using(var p=Process.Start(psi)){p.WaitForExit();Check(p.ExitCode!=0,"reject wrong browser origin");}
            Install.Run(cli);
            Check(File.Exists(Install.Config),"repair and native ping");
            using(var k=Registry.CurrentUser.OpenSubKey(Install.Browsers[0],true)){k.SetValue("","unrelated");}
            bool refused=false;try{Install.CheckOwnership();}catch(ApplicationException){refused=true;}
            Check(refused && Install.Registered(Install.Browsers[0])=="unrelated","protect other registrations");
            using(var k=Registry.CurrentUser.OpenSubKey(Install.Browsers[0],true)){k.SetValue("",Install.Manifest);}
            Install.Remove();
            Check(!Directory.Exists(temp)&&Install.Browsers.All(k=>Install.Registered(k)==null),"remove only isolated installation");
        }finally{
            foreach(string key in Install.Browsers)Registry.CurrentUser.DeleteSubKey(key,false);
        }
    }
}
