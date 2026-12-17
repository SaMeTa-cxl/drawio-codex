package main

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

const dialog = `on run argv
 set bodyText to item 1 of argv
 set choices to items 2 thru -1 of argv
 set frontChoice to last item of choices
 activate
 set picked to display dialog bodyText buttons choices default button frontChoice with title "Draw.io · Codex 协作"
 return button returned of picked
end run`

func apple(script string, args ...string) string {
	cmd := exec.Command("/usr/bin/osascript", append([]string{"-"}, args...)...)
	cmd.Stdin = strings.NewReader(script)
	data, err := cmd.Output()
	if err != nil {
		return ""
	}
	return strings.TrimSuffix(string(data), "\n")
}
func ask(text string, buttons ...string) string {
	return apple(dialog, append([]string{text}, buttons...)...)
}
func explain(err error) {
	var pe *os.PathError
	if errors.As(err, &pe) {
		ask("无法访问安装目录，请检查当前用户的文件权限。", "关闭")
		return
	}
	ask(err.Error(), "关闭")
}
func next(l layout) {
	for {
		s := ask("已通过本机连接自检。\n\n1. 打开 Chrome 的 chrome://extensions/ 或 Edge 的 edge://extensions/。\n2. 打开开发者模式，选择「加载已解压的扩展程序」。\n3. 复制下方目录后，在文件选择窗口按 ⇧⌘G，粘贴并确认。\n\n"+l.extension()+"\n\n已安装过的扩展只需重新加载，然后保存并刷新绘图页。", "完成", "在访达中显示", "复制目录")
		switch s {
		case "复制目录":
			cmd := exec.Command("/usr/bin/pbcopy")
			cmd.Stdin = bytes.NewBufferString(l.extension())
			if cmd.Run() != nil {
				ask("复制失败，请从访达选择 extension 目录。", "关闭")
				continue
			}
			ask("已复制目录。请在浏览器加载扩展，随后打开 app.diagrams.net。", "完成")
			return
		case "在访达中显示":
			exec.Command("/usr/bin/open", "-R", l.extension()).Run()
		default:
			return
		}
	}
}
func gui(l layout) {
	if l.stored().Launcher != "" {
		switch ask("Draw.io · Codex 协作已安装。可更新扩展、重新检测 Codex 或卸载本机组件。", "退出", "卸载", "更新或修复") {
		case "卸载":
			if ask("请先保存并关闭绘图标签页。将移除本机连接和扩展文件，保留 Codex 配置和你的图表。", "确认卸载", "取消") == "确认卸载" {
				if err := l.uninstall(); err != nil {
					explain(err)
				} else {
					ask("已卸载本机组件。请从浏览器扩展管理页移除 Draw.io · Codex 协作。", "完成")
				}
			}
			return
		case "更新或修复":
		default:
			return
		}
	}
	c := l.detect()
	for {
		label := "使用当前用户的 Codex CLI"
		if c.Managed {
			label = "使用已配置的订阅中心启动器"
		}
		text := label + "。请确认启动器可信。\n\n" + c.Launcher + "\n\n为当前用户安装 Chrome 和 Edge 扩展组件，并检查登录状态。安装时不发送图表。"
		choices := []string{"取消", "选择其他", "安装并检查"}
		if c.Launcher == "" {
			text = "未发现可用启动器。请先安装 Codex CLI 或手动选择已配置的 codex 可执行文件。"
			if c.Managed {
				text = "请先完成订阅中心设备接入，或手动选择已配置的 Codex 订阅中心启动器。"
			}
			choices = []string{"取消", "选择其他"}
		}
		switch ask(text, choices...) {
		case "选择其他":
			file := apple(`activate
return POSIX path of (choose file with prompt "选择已配置的 Codex 启动器，按 ⇧⌘G 可输入完整路径")`)
			if file == "" {
				return
			}
			if !valid(file) || c.Managed && !wrapper(file) {
				ask("请选择可执行的 Codex 启动器。受管设备需要使用订阅中心启动器。", "关闭")
				continue
			}
			c.Launcher = file
		case "安装并检查":
			if err := l.install(c); err != nil {
				explain(err)
				continue
			}
			next(l)
			return
		default:
			return
		}
	}
}
func main() {
	me, err := os.Executable()
	if err != nil {
		os.Exit(1)
	}
	if filepath.Base(me) == exeName {
		if len(os.Args) < 2 || os.Args[1] != origin {
			os.Exit(1)
		}
		if serve(filepath.Dir(me), os.Stdin, os.Stdout) != nil {
			os.Exit(1)
		}
		return
	}
	home, err := os.UserHomeDir()
	if err != nil || !filepath.IsAbs(home) || os.Geteuid() == 0 {
		os.Exit(1)
	}
	l := paths(home)
	if len(os.Args) < 2 || strings.HasPrefix(os.Args[1], "-psn_") {
		gui(l)
		return
	}
	switch os.Args[1] {
	case "--install":
		c := l.detect()
		if len(os.Args) > 2 {
			c.Launcher = os.Args[2]
		}
		err = l.install(c)
		if err == nil {
			fmt.Println(l.extension())
		}
	case "--uninstall":
		err = l.uninstall()
	case "--check":
		err = l.checkHost()
	default:
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
