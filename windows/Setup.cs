using System;
using System.Drawing;
using System.Windows.Forms;
using System.IO;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Reflection;
[assembly: AssemblyTitle("Draw.io · Codex 协作")]
[assembly: AssemblyVersion("1.7.0.0")]

internal sealed class Setup : Form {
    static readonly Color Blue=Color.FromArgb(25,77,147), Ink=Color.FromArgb(24,43,67), Muted=Color.FromArgb(72,91,113);
    readonly TextBox file=new TextBox(),folder=new TextBox();
    Button install,browse,remove,copy;
    Label status;
    bool busy;
    Label Caption(string text,int x,int y,int w,int h,float size,Color color,bool bold=false){
        var l=new Label{Text=text,Location=new Point(x,y),Size=new Size(w,h),ForeColor=color,
            Font=new Font("Microsoft YaHei UI",size,bold?FontStyle.Bold:FontStyle.Regular),UseMnemonic=false};
        Controls.Add(l);return l;
    }
    Button ActionButton(string text,int x,int y,int w,EventHandler click,bool primary=false){
        var b=new Button{Text=text,Location=new Point(x,y),Size=new Size(w,35),FlatStyle=FlatStyle.Flat,
            ForeColor=primary?Color.White:Blue,BackColor=primary?Blue:Color.White,Cursor=Cursors.Hand};
        b.FlatAppearance.BorderColor=primary?Blue:Color.FromArgb(193,207,226);b.Click+=click;Controls.Add(b);return b;
    }
    void CopyText(string value){
        try{Clipboard.SetText(value);status.ForeColor=Blue;status.Text="已复制  "+value;}
        catch{status.Text="剪贴板暂时不可用，请手动复制。";}
    }
    internal Setup(){
        Text="Draw.io · Codex 协作   1.7.0";BackColor=Color.White;
        AutoScaleMode=AutoScaleMode.Dpi;AutoScaleDimensions=new SizeF(96,96);
        Font=new Font("Microsoft YaHei UI",9.5f);ClientSize=new Size(620,506);
        MaximizeBox=false;FormBorderStyle=FormBorderStyle.FixedDialog;StartPosition=FormStartPosition.CenterScreen;
        Caption("在 draw.io 里使用 Codex",26,20,565,40,17,Ink,true);
        Caption("仅为当前 Windows 用户安装，支持 Edge 和 Chrome。",28,64,565,26,10,Muted);
        Caption("1   连接本机 Codex CLI",28,105,560,28,11,Ink,true);
        file.SetBounds(30,140,451,28);file.TabStop=false;file.ReadOnly=true;file.BackColor=Color.White;file.Text=Install.Find();
        Controls.Add(file);
        browse=ActionButton("选择文件",490,135,100,delegate{
            using(var dialog=new OpenFileDialog{Filter="Codex CLI|codex.cmd;codex.exe;codex.bat;codex.ps1",Title="选择你信任的本机 Codex CLI 启动器"}){
                if(dialog.ShowDialog()!=DialogResult.OK)return;
                try{Cli.Validate(dialog.FileName,Install.RequiresCenter());file.Text=dialog.FileName;status.Text="点击安装，检查所选启动器。";install.Enabled=true;}
                catch(Exception e){Report(e);}
            }
        });
        install=ActionButton("安装并检查连接",30,184,164,async delegate{await Update(false);},true);
        remove=ActionButton("卸载本机组件",208,184,130,async delegate{
            if(MessageBox.Show("请先关闭使用该插件的绘图标签页。继续卸载本机组件？你的图表和 Codex 配置会保留。","卸载",MessageBoxButtons.OKCancel)==DialogResult.OK)await Update(true);
        });
        status=Caption("",28,230,565,58,9.6f,Muted);
        Caption("2   在浏览器加载扩展",28,295,560,28,11,Ink,true);
        Caption("点击下方按钮复制管理页地址，粘贴到浏览器地址栏并打开。",28,329,560,24,9.5f,Muted);
        ActionButton("复制 Edge 地址",30,360,148,delegate{CopyText("edge://extensions/");});
        ActionButton("复制 Chrome 地址",190,360,162,delegate{CopyText("chrome://extensions/");});
        Caption("开启开发者模式，选「加载已解压的扩展程序」，粘贴以下目录。",28,405,565,26,9.5f,Muted);
        folder.SetBounds(30,445,451,28);folder.ReadOnly=true;folder.Text=Install.Extension;folder.BackColor=Color.White;
        Controls.Add(folder);copy=ActionButton("复制目录",490,440,100,delegate{CopyText(folder.Text);});
        status.Text=file.Text.Length==0?Cli.Missing(Install.RequiresCenter()):(Install.RequiresCenter()?"已识别订阅中心启动器。安装时将沿用当前设备授权。":"请确认以上启动器可信。安装时会检查当前 CLI 登录状态。");
        Toggle(false);ActiveControl=install.Enabled?install:browse;
        FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
    }
    void Toggle(bool value){
        busy=value;browse.Enabled=!busy;install.Enabled=!busy&&file.Text.Length>0;
        remove.Enabled=!busy&&Array.Exists(Install.Browsers,k=>Install.Same(Install.Registered(k),Install.Manifest));
        copy.Enabled=remove.Enabled&&Directory.Exists(Install.Extension);
    }
    void Report(Exception ex){
        status.ForeColor=Color.FromArgb(148,57,22);
        status.Text=ex is ApplicationException?ex.Message:ex is IOException?"文件正在使用或不可写，请关闭使用插件的绘图标签页后重试。":"操作失败，请检查本机 Codex 启动器及当前用户的文件权限。";
    }
    async Task Update(bool uninstall){
        Toggle(true);status.ForeColor=Muted;status.Text=uninstall?"正在卸载…":"正在验证 CLI、登录状态和本机连接…";
        string path=file.Text;
        try{
            await Task.Run(()=>{if(uninstall)Install.Remove();else Install.Run(path);});
            status.ForeColor=Color.FromArgb(13,113,83);
            status.Text=uninstall?"已卸载本机组件。请在浏览器扩展页移除 Draw.io · Codex 协作。":"本机连接自检通过。首次使用请完成第 2 步。已安装的扩展请重新加载，然后保存并刷新绘图页。";
        }catch(Exception e){Report(e);}finally{Toggle(false);}
    }
    [STAThread] static int Main(string[] args){
        try{
            Install.Init(Array.IndexOf(args,"--source")>=0);
            if(Array.IndexOf(args,"--install")>=0){Install.Run(Install.Find());return 0;}
            if(Array.IndexOf(args,"--uninstall")>=0){Install.Remove();return 0;}
            if(Array.IndexOf(args,"--check")>=0){Cli.Probe(Install.Find(),Cli.Base,Install.RequiresCenter(),true);return 0;}
            Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Setup());return 0;
        }catch(Exception e){
            if(args.Length==0)MessageBox.Show(e is ApplicationException?e.Message:"安装程序无法启动，请检查文件权限。");
            return 1;
        }
    }
}
