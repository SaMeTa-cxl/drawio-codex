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
    const int InputLimit=11600000;
    static readonly Regex ModelId=new Regex(@"\A[A-Za-z0-9][A-Za-z0-9._-]{0,95}\z");
    static readonly Regex Effort=new Regex(@"\A(none|minimal|low|medium|high|xhigh|max|ultra|persistent)\z");
    const string Exec="exec --skip-git-repo-check --ephemeral --sandbox read-only -c features.shell_tool=true -c web_search=live -c mcp_servers.cua_repl.enabled=false -c mcp_servers.node_repl.enabled=false -c mcp_servers.cannlab.enabled=false --json --output-schema schema.json -";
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
    static void Connect(bool capabilities){
        var config=Cli.Parse(File.ReadAllText(Path.Combine(Cli.Base,"launcher.json")));
        launcher=Cli.Text(config,"launcher");
        managed=Cli.Managed||Object.Equals(config["managed"],true);
        Cli.Probe(launcher,Cli.Base,managed,false);
        ready=true;
        if(capabilities)Send(new{ready=true,imageInput=true,diagramImage=true,visualReview=true,models=Models()});
        else Send(new{ready=true});
    }
    // Expose only names and supported levels, never the rest of the local cache.
    static List<object> Models(){
        var result=new List<object>();
        try{
            string dir=Environment.GetEnvironmentVariable("CODEX_HOME");
            if(String.IsNullOrEmpty(dir))dir=Path.Combine(Cli.Home,".codex");
            string path=Path.Combine(dir,"models_cache.json");
            if(!File.Exists(path)||new FileInfo(path).Length>InputLimit)return result;
            foreach(Map entry in (IList)Cli.Parse(File.ReadAllText(path))["models"]){
                string slug=Cli.Text(entry,"slug");
                if(!ModelId.IsMatch(slug??"")||Cli.Text(entry,"visibility")!="list")continue;
                var levels=new List<string>();
                if(entry.ContainsKey("supported_reasoning_levels")&&entry["supported_reasoning_levels"] is IList)
                    foreach(Map level in (IList)entry["supported_reasoning_levels"]){
                        string name=Cli.Text(level,"effort");
                        if(Effort.IsMatch(name??""))levels.Add(name);
                    }
                result.Add(new{slug,levels});
            }
        }catch{} // A missing or stale cache must not prevent following the CLI defaults.
        return result;
    }
    static string Options(Map m,List<FileStream> files){
        string model=Cli.Text(m,"model")??"",effort=Cli.Text(m,"effort")??"",args="";
        if(model!=""){
            if(!ModelId.IsMatch(model))throw new ApplicationException("请选择有效的模型。");
            args+=" --model "+model;
        }
        if(effort!=""){
            if(!Effort.IsMatch(effort))throw new ApplicationException("请选择有效的推理强度。");
            args+=" -c model_reasoning_effort="+effort;
        }
        var images=m.ContainsKey("images")?m["images"] as IList:new object[0];
        if(images==null||images.Count>4)throw new ApplicationException("每次最多添加 4 张图片。");
        var ordered=new ArrayList();
        if(m.ContainsKey("diagramImage"))ordered.Add(m["diagramImage"]);
        ordered.AddRange(images);
        foreach(object item in ordered){
            string data=item as string;
            if(String.IsNullOrEmpty(data)||data.Length>2097152)throw new ApplicationException("图片过大或无法读取。");
            byte[] bytes;
            try{bytes=Convert.FromBase64String(data);}catch(FormatException){throw new ApplicationException("图片数据无效。");}
            string ext=data.StartsWith("iVBORw0KGgo",StringComparison.Ordinal)?".png":data.StartsWith("/9j/",StringComparison.Ordinal)?".jpg":null;
            if(ext==null||bytes.Length<16)throw new ApplicationException("图片格式无效。");
            string path=Path.Combine(Path.GetTempPath(),"drawio-"+Guid.NewGuid().ToString("N")+ext);
            if(path.IndexOfAny(new[]{'%','"','\r','\n'})>=0)throw new ApplicationException("请检查系统临时目录。");
            // Only generated names reach the CLI. Closing our last handle also cleans up on host exit.
            var file=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.Read|FileShare.Delete,4096,FileOptions.DeleteOnClose);
            files.Add(file);file.Write(bytes,0,bytes.Length);file.Flush();
            args+=" --image \""+path+"\"";
        }
        return args;
    }
    // Forward only public updates and operation categories, never raw commands or output.
    static void Progress(Process p,Map item,bool done){
        string kind=Cli.Text(item,"type"),text="";
        if(kind=="agent_message"){
            text=(Cli.Text(item,"text")??"").Trim();
            if(!done||text==""||text.StartsWith("{")||text.StartsWith("[")||text.StartsWith("\x60\x60\x60")||Cli.Text(item,"phase")=="final_answer")return;
            if(text.Length>500)text=text.Substring(0,500)+"…";
        }else if(kind=="command_execution"){
            if(Regex.IsMatch(Cli.Text(item,"command")??"",@"\b(Get-Content|ReadAllText|cat|head|tail|rg|Select-String)\b",RegexOptions.IgnoreCase))kind="file";
        }else if(kind!="web_search"&&kind!="tool_call"&&kind!="mcp_tool_call")return;
        bool failed=Cli.Text(item,"status")=="failed"||(item.ContainsKey("exit_code")&&item["exit_code"]!=null&&!Object.Equals(item["exit_code"],0));
        var update=new{kind,id=Cli.Text(item,"id"),done,failed,text};
        lock(Gate){if(active==p)Send(new{progress=update});}
    }
    static object Result(string reply,string stderr,int exit){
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
    static async Task Query(Process p,byte[] data,bool ask,bool progress,List<FileStream> files){
        object answer;
        try{
            var stderr=p.StandardError.ReadToEndAsync();
            await p.StandardInput.BaseStream.WriteAsync(data,0,data.Length);
            p.StandardInput.Close();
            string line,last=null,problem="";
            while((line=await p.StandardOutput.ReadLineAsync())!=null){
                Map evt;
                try{evt=Cli.Parse(line);}catch{continue;}
                if(evt==null)continue;
                string type=Cli.Text(evt,"type");
                if((type=="turn.failed"||type=="error")&&problem.Length<16384)problem+=line;
                if((type!="item.completed"&&type!="item.started")||!evt.ContainsKey("item"))continue;
                var item=evt["item"] as Map;
                if(item==null)continue;
                bool done=type=="item.completed";
                if(done&&Cli.Text(item,"type")=="agent_message")last=Cli.Text(item,"text");
                if(progress)Progress(p,item,done);
            }
            p.WaitForExit();
            answer=Result(last,problem+await stderr,p.ExitCode);
            var msg=answer as Map;
            if(ask&&msg!=null)msg["changes"]=new object[0];
        }catch{Cli.Stop(p);answer=new{error="Codex 运行中断，请重试。"};}
        finally{foreach(var file in files)file.Dispose();}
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
        if(type=="ping"){ready=false;Connect(m.ContainsKey("capabilities")&&Object.Equals(m["capabilities"],true));return;}
        if(!ready){Send(new{error="请重新连接本机 Codex。"});return;}
        string prompt=Cli.Text(m,"prompt");
        IList cells=m.ContainsKey("cells")?m["cells"] as IList:null;
        IList history=m.ContainsKey("history")?m["history"] as IList:null;
        if(type!="ask"||String.IsNullOrWhiteSpace(prompt)||prompt.Length>4000||cells==null||cells.Count>1200||(history!=null&&history.Count>6)){
            Send(new{error="请缩小选区或缩短问题。"});return;
        }
        bool ask=Cli.Text(m,"mode")=="ask";
        bool checking=!ask&&m.ContainsKey("visualReview")&&Object.Equals(m["visualReview"],true);
        string payload=Cli.Json(new{mode=checking?"视觉复查":ask?"问答":"建议修改",scope=Cli.Text(m,"scope")=="page"?"当前页":"当前选区",firstImageIsDiagram=m.ContainsKey("diagramImage"),history=history??new object[0],diagram=cells,request=prompt});
        byte[] data=Cli.Utf8.GetBytes(File.ReadAllText(Path.Combine(Cli.Base,"instructions.txt"))+"\n"+payload);
        var files=new List<FileStream>();
        try{
            string args=Exec.Insert(4,Options(m,files));
            var p=Cli.Start(launcher,args,Cli.Base,managed);
            lock(Gate){active=p;}
            bool progress=m.ContainsKey("progress")&&Object.Equals(m["progress"],true);
            Task.Run(()=>Query(p,data,ask,progress,files));
        }catch{foreach(var file in files)file.Dispose();throw;}
    }
    static int Main(string[] args){
        if(args.Length<1||args[0]!=Cli.Origin)return 1;
        try{
            output=new BinaryWriter(Console.OpenStandardOutput());
            var input=new BinaryReader(Console.OpenStandardInput());
            while(true){
                int length=input.ReadInt32();if(length<=0||length>InputLimit)return 2;
                byte[] data=input.ReadBytes(length);if(data.Length!=length)return 2;
                try{Request(Cli.Parse(Cli.Utf8.GetString(data)));}
                catch(ApplicationException e){Send(new{error=e.Message});}
                catch{Send(new{error="本机组件无法启动，请打开安装程序进行修复。"});}
            }
        }catch(EndOfStreamException){return 0;}catch(IOException){return 0;}finally{Cancel();}
    }
}
