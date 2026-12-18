using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Text.RegularExpressions;

internal static class Cli {
    internal const string Origin="chrome-extension://lbkiejjaagdhinokgbjkdcfikoomgjpe/";
    internal static readonly Encoding Utf8=new UTF8Encoding(false);
    internal static readonly string Base=AppDomain.CurrentDomain.BaseDirectory;
    internal static string Local {get{return Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);}}
    internal static string Home {get{return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);}}
    internal static string Npm {get{return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"npm");}}
    internal static bool Managed {
        get {
            if (!String.IsNullOrEmpty(Environment.GetEnvironmentVariable("CODEX_REFRESH_TOKEN_URL_OVERRIDE"))) return true;
            foreach(string dir in new[]{Path.Combine(Home,".codex"),Environment.GetEnvironmentVariable("CODEX_HOME")})
                if(!String.IsNullOrEmpty(dir) && (File.Exists(Path.Combine(dir,"center-client.py")) || File.Exists(Path.Combine(dir,"center-launch.json"))))return true;
            return CenterScript(Path.Combine(Npm,"codex.cmd"));
        }
    }
    internal static bool CenterScript(string file) {
        if(!File.Exists(file)||!Regex.IsMatch(file,@"\.(cmd|bat|ps1)$",RegexOptions.IgnoreCase))return false;
        try {return File.ReadAllText(file).IndexOf("center-client.py",StringComparison.OrdinalIgnoreCase)>=0;} catch{return false;}
    }
    internal static bool Supported(string file) {
        return !String.IsNullOrWhiteSpace(file) && Regex.IsMatch(file,@"^[a-z]:\\",RegexOptions.IgnoreCase) &&
            Regex.IsMatch(Path.GetFileName(file),@"^codex\.(exe|cmd|bat|ps1)$",RegexOptions.IgnoreCase) && File.Exists(file);
    }
    internal static IEnumerable<string> Folders(){
        yield return Npm;
        foreach(string part in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){
            string dir=part.Trim().Trim('"');
            if(Regex.IsMatch(dir,@"^[a-z]:\\",RegexOptions.IgnoreCase))yield return dir;
        }
        yield return Path.Combine(Home,".local","bin");
        yield return Path.Combine(Home,".cargo","bin");
        yield return Path.Combine(Local,"Microsoft","WinGet","Links");
        yield return Path.Combine(Local,"Programs","Codex");
        yield return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs");
    }
    internal static string Discover(){return SelectLauncher(Folders(),Managed);}
    internal static string SelectLauncher(IEnumerable<string> folders,bool managed){
        foreach(string dir in folders)foreach(string leaf in new[]{"codex.cmd","codex.exe","codex.bat","codex.ps1"}){
            try{
                string file=Path.GetFullPath(Path.Combine(dir,leaf));
                if(Supported(file) && (!managed || CenterScript(file)))return file;
            }catch(ArgumentException){}catch(NotSupportedException){}catch(PathTooLongException){}
        }
        return "";
    }
    internal static string Missing(bool managed){
        return managed?"请先通过订阅中心修复这台电脑的 Codex 启动器，再重试。":"未找到 Codex CLI。请先安装，或选择本机的 codex 启动器。";
    }
    internal static void Validate(string file,bool managed){
        if(!Supported(file)||((managed||Managed)&&!CenterScript(file)))throw new ApplicationException(Missing(managed||Managed));
    }
    internal static Process Start(string file,string args,string cwd,bool managed){
        Validate(file,managed);
        var p=new ProcessStartInfo(file,args);
        string ext=Path.GetExtension(file).ToLowerInvariant();
        if(ext==".cmd"||ext==".bat"){
            p.FileName=Path.Combine(Environment.SystemDirectory,"cmd.exe");
            p.EnvironmentVariables["DRAWIO_CODEX_CLI"]=file;
            p.Arguments="/d /v:off /s /c \"\"%DRAWIO_CODEX_CLI%\" "+args+"\"";
        }else if(ext==".ps1"){
            p.FileName=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
            p.Arguments="-NoLogo -NoProfile -NonInteractive -File \""+file+"\" "+args;
        }
        p.WorkingDirectory=cwd;
        p.UseShellExecute=false;p.CreateNoWindow=true;
        p.RedirectStandardInput=p.RedirectStandardOutput=p.RedirectStandardError=true;
        p.StandardOutputEncoding=p.StandardErrorEncoding=Utf8;
        // Keep the configured launcher, its environment and its login intact.
        return Process.Start(p);
    }
    internal static void Stop(Process p){
        if(p==null)return;
        try{
            if(p.HasExited)return;
            var psi=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"taskkill.exe"),"/pid "+p.Id+" /t /f");
            psi.UseShellExecute=false;psi.CreateNoWindow=true;psi.RedirectStandardOutput=psi.RedirectStandardError=true;
            using(var killer=Process.Start(psi)){killer.WaitForExit(2500);}
        }catch{try{if(!p.HasExited)p.Kill();}catch{}}
    }
    internal static void Probe(string file,string cwd,bool managed,bool full){
        // Some managed launchers intercept --help before it reaches the CLI.
        foreach(string args in !full?new[]{"login status"}:managed?new[]{"--version","login status"}:new[]{"--version","exec --help","login status"}){
            using(var p=Start(file,args,cwd,managed)){
                var stdout=p.StandardOutput.ReadToEndAsync();var stderr=p.StandardError.ReadToEndAsync();
                p.StandardInput.Close();
                if(!p.WaitForExit(full?15000:6000)){Stop(p);throw new ApplicationException("Codex 启动超时，请检查本机启动器后重试。");}
                if(!Task.WaitAll(new Task[]{stdout,stderr},1000))throw new ApplicationException("Codex 未能完成检查，请重试。");
                if(args=="login status"){
                    if(p.ExitCode!=0)throw new ApplicationException(managed?"请检查订阅中心的设备授权和同步状态。":"未能确认 Codex 登录，请在终端检查 codex login status。");
                }else if(p.ExitCode!=0 || (args=="--version"?!stdout.Result.Contains("codex"):(!stdout.Result.Contains("--ephemeral")||!stdout.Result.Contains("--output-schema")||!stdout.Result.Contains("--json"))))
                    throw new ApplicationException("当前启动器无法运行所需的 Codex CLI 命令，请检查安装或升级 CLI。");
            }
        }
    }
    internal static string Json(object value){return new JavaScriptSerializer().Serialize(value);}
    internal static Dictionary<string,object> Parse(string text){return new JavaScriptSerializer{MaxJsonLength=11600000}.Deserialize<Dictionary<string,object>>(text);}
    internal static string Text(Dictionary<string,object> obj,string key){
        object val;return obj!=null&&obj.TryGetValue(key,out val)?val as string:null;
    }
}
