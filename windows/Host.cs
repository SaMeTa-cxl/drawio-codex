using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Map=System.Collections.Generic.Dictionary<string,object>;

internal static class Host {
    const int Limit=640000;
    const string Exec="exec --skip-git-repo-check --ephemeral --sandbox read-only -c features.shell_tool=false -c mcp_servers.cua_repl.enabled=false -c mcp_servers.node_repl.enabled=false -c mcp_servers.cannlab.enabled=false --json --output-schema schema.json -";
    static readonly object Gate=new object();
    static BinaryWriter output;
    static Process active;
    static string launcher;
    static bool managed,ready;
    static void Send(object value){
        byte[] data=Cli.Utf8.GetBytes(Cli.Json(value));
        if(data.Length>Limit)data=Cli.Utf8.GetBytes(Cli.Json(new{error="结果过长，请缩小修改范围。"}));
        lock(Gate){output.Write(data.Length);output.Write(data);output.Flush();}
    }
    static void Cancel(){
        Process p;lock(Gate){p=active;active=null;}
        Cli.Stop(p);
    }
    static void Connect(){
        var config=Cli.Parse(File.ReadAllText(Path.Combine(Cli.Base,"launcher.json")));
        launcher=Cli.Text(config,"launcher");
        managed=Cli.Managed||Object.Equals(config["managed"],true);
        Cli.Probe(launcher,Cli.Base,managed,false);
        ready=true;Send(new{ready=true});
    }
    static object Result(string text,string stderr,int exit){
        string reply=null;
        foreach(string line in text.Split('\n')){
            try{
                var evt=Cli.Parse(line);string type=Cli.Text(evt,"type");
                if(type=="item.completed"){
                    var item=evt["item"] as Map;
                    if(Cli.Text(item,"type")=="agent_message")reply=Cli.Text(item,"text");
                }else if(type=="turn.failed"||type=="error")stderr+="\n"+line;
            }catch{}
        }
        if(exit==0 && reply!=null){
            try{
                var message=Cli.Parse(reply);
                if(Cli.Text(message,"reply")!=null && message["changes"] is IList)return message;
            }catch{}
        }
        if(Regex.IsMatch(stderr,"401|unauthori|login|sign in",RegexOptions.IgnoreCase))
            return new{error=managed?"请检查订阅中心的授权和同步状态。":"请检查本机 Codex 登录状态。"};
        if(Regex.IsMatch(stderr,"quota|usage limit|rate limit|429",RegexOptions.IgnoreCase))
            return new{error="Codex 用量或请求频率受限，请稍后再试。"};
        return new{error="没有收到有效建议。请检查 Codex 版本、网络和模型配置。"};
    }
    static async Task Query(Process p,byte[] data,bool ask){
        object answer;
        try{
            var stdout=p.StandardOutput.ReadToEndAsync();var stderr=p.StandardError.ReadToEndAsync();
            await p.StandardInput.BaseStream.WriteAsync(data,0,data.Length);
            p.StandardInput.Close();
            await Task.WhenAll(stdout,stderr);
            p.WaitForExit();
            answer=Result(stdout.Result,stderr.Result,p.ExitCode);
            var msg=answer as Map;
            if(ask&&msg!=null)msg["changes"]=new object[0];
        }catch{Cli.Stop(p);answer=new{error="Codex 运行中断，请重试。"};}
        try{
            lock(Gate){
                if(active!=p)return;
                active=null;Send(answer);
            }
        }catch(IOException){}finally{p.Dispose();}
    }
    static void Request(Map m){
        string type=Cli.Text(m,"type");
        if(type=="cancel"){Cancel();Send(new{cancelled=true});return;}
        lock(Gate){if(active!=null){Send(new{error="请先等当前任务结束。"});return;}}
        if(type=="ping"){ready=false;Connect();return;}
        if(!ready){Send(new{error="请重新连接本机 Codex。"});return;}
        string prompt=Cli.Text(m,"prompt");
        IList cells=m.ContainsKey("cells")?m["cells"] as IList:null;
        IList history=m.ContainsKey("history")?m["history"] as IList:null;
        if(type!="ask"||String.IsNullOrWhiteSpace(prompt)||prompt.Length>4000||cells==null||cells.Count>1200||(history!=null&&history.Count>6)){
            Send(new{error="请缩小选区或缩短问题。"});return;
        }
        bool ask=Cli.Text(m,"mode")=="ask";
        string payload=Cli.Json(new{mode=ask?"问答":"建议修改",scope=Cli.Text(m,"scope")=="page"?"当前页":"当前选区",history=history??new object[0],diagram=cells,request=prompt});
        byte[] data=Cli.Utf8.GetBytes(File.ReadAllText(Path.Combine(Cli.Base,"instructions.txt"))+"\n"+payload);
        var p=Cli.Start(launcher,Exec,Cli.Base,managed);
        lock(Gate){active=p;}
        Task.Run(()=>Query(p,data,ask));
    }
    static int Main(string[] args){
        if(args.Length<1||args[0]!=Cli.Origin)return 1;
        try{
            output=new BinaryWriter(Console.OpenStandardOutput());
            var input=new BinaryReader(Console.OpenStandardInput());
            while(true){
                int length=input.ReadInt32();if(length<=0||length>Limit)return 2;
                byte[] data=input.ReadBytes(length);if(data.Length!=length)return 2;
                try{Request(Cli.Parse(Cli.Utf8.GetString(data)));}
                catch(ApplicationException e){Send(new{error=e.Message});}
                catch{Send(new{error="本机组件无法启动，请打开安装程序进行修复。"});}
            }
        }catch(EndOfStreamException){return 0;}catch(IOException){return 0;}finally{Cancel();}
    }
}
