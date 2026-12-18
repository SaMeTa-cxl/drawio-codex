package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"
	"unicode/utf8"
)

const origin = "chrome-extension://lbkiejjaagdhinokgbjkdcfikoomgjpe/"
const limit = 640000
const inputLimit = 11600000

var modelID = regexp.MustCompile("^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")
var effortID = regexp.MustCompile("^(none|minimal|low|medium|high|xhigh|max|ultra|persistent)$")

func models() []obj {
	result := []obj{}
	dir := os.Getenv("CODEX_HOME")
	if dir == "" {
		dir = filepath.Join(os.Getenv("HOME"), ".codex")
	}
	f, err := os.Open(filepath.Join(dir, "models_cache.json"))
	if err != nil {
		return result
	}
	defer f.Close()
	var cache struct {
		Models []struct {
			Slug, Visibility string
			Levels           []struct{ Effort string } `json:"supported_reasoning_levels"`
		}
	}
	if json.NewDecoder(io.LimitReader(f, inputLimit)).Decode(&cache) != nil {
		return result
	}
	for _, m := range cache.Models {
		if m.Visibility != "list" || !modelID.MatchString(m.Slug) {
			continue
		}
		levels := []string{}
		for _, l := range m.Levels {
			if effortID.MatchString(l.Effort) {
				levels = append(levels, l.Effort)
			}
		}
		result = append(result, obj{"slug": m.Slug, "levels": levels})
	}
	return result
}

type config struct {
	Launcher string
	Managed  bool
}
type request struct {
	Capabilities              bool
	Progress                  bool
	VisualReview              bool
	Type, Mode, Scope, Prompt string
	Model, Effort             string
	Images                    []string
	DiagramImage              string
	Cells, History            []json.RawMessage
}
type answer struct {
	Reply   string            `json:"reply"`
	Changes []json.RawMessage `json:"changes"`
}
type obj map[string]any
type limited struct {
	bytes.Buffer
	max int
}

func (l *limited) Write(b []byte) (int, error) {
	n := len(b)
	if l.Len() < l.max {
		l.Buffer.Write(b[:min(n, l.max-l.Len())])
	}
	return n, nil
}
func (l *limited) ReadFrom(r io.Reader) (int64, error) { return io.Copy(struct{ io.Writer }{l}, r) }

func (c config) command(ctx context.Context, dir string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, c.Launcher, args...)
	cmd.Dir = dir
	// Browser launches do not necessarily inherit Homebrew or npm paths.
	cmd.Env = append(os.Environ(), "PATH="+filepath.Dir(c.Launcher)+":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:"+os.Getenv("PATH"))
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) }
	cmd.WaitDelay = time.Second
	return cmd
}
func (c config) probe(dir string, version bool) error {
	if !valid(c.Launcher) || (c.Managed || managed()) && !wrapper(c.Launcher) {
		return errors.New("Codex 启动器不可用，请重新打开安装器检查配置。")
	}
	if version {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		var out = limited{max: 2048}
		cmd := c.command(ctx, dir, "--version")
		cmd.Stdout = &out
		if cmd.Run() != nil || !strings.Contains(strings.ToLower(out.String()), "codex") {
			return errors.New("无法启动 Codex CLI，请确认选中的文件能运行 codex --version。")
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	if c.command(ctx, dir, "login", "status").Run() != nil {
		if ctx.Err() != nil {
			return errors.New("本机 Codex 启动超时，请检查启动器后重试。")
		}
		if c.Managed {
			return errors.New("请检查订阅中心的设备授权与凭据同步状态。")
		}
		return errors.New("无法确认本机登录，请先在终端检查 codex login status。")
	}
	return nil
}

type cliItem struct {
	Type, ID, Text, Status, Phase, Command string
	ExitCode                               int `json:"exit_code"`
}

var fileCommand = regexp.MustCompile("(?i)\\b(Get-Content|ReadAllText|cat|head|tail|rg|Select-String)\\b")

func (item cliItem) update(done bool) obj {
	kind, text := item.Type, ""
	switch kind {
	case "agent_message":
		text = strings.TrimSpace(item.Text)
		if !done || text == "" || strings.HasPrefix(text, "{") || strings.HasPrefix(text, "[") || strings.HasPrefix(text, "\x60\x60\x60") || item.Phase == "final_answer" {
			return nil
		}
		if r := []rune(text); len(r) > 500 {
			text = string(r[:500]) + "…"
		}
	case "command_execution":
		if fileCommand.MatchString(item.Command) {
			kind = "file"
		}
	case "web_search", "tool_call", "mcp_tool_call":
	default:
		return nil
	}
	return obj{"progress": obj{"kind": kind, "id": item.ID, "done": done, "failed": item.Status == "failed" || item.ExitCode != 0, "text": text}}
}

func (c config) query(ctx context.Context, dir string, m request, progress chan<- obj) any {
	if strings.TrimSpace(m.Prompt) == "" || utf8.RuneCountInString(m.Prompt) > 4000 || m.Cells == nil || len(m.Cells) > 1200 || len(m.History) > 6 {
		return obj{"error": "请缩小选区或缩短问题。"}
	}
	if !valid(c.Launcher) || (c.Managed || managed()) && !wrapper(c.Launcher) {
		return obj{"error": "启动器已变更，请重新运行安装器。"}
	}
	mode, scope := "建议修改", "当前选区"
	if m.Mode == "ask" {
		mode = "问答"
	} else if m.VisualReview {
		mode = "视觉复查"
	}
	if m.Scope == "page" {
		scope = "当前页"
	}
	data, err := json.Marshal(obj{"mode": mode, "scope": scope, "firstImageIsDiagram": m.DiagramImage != "", "diagram": m.Cells, "history": m.History, "request": m.Prompt})
	if err != nil {
		return obj{"error": "请求格式无效。"}
	}
	instructions, _ := assets.ReadFile("assets/instructions.txt")
	args := []string{"exec"}
	if m.Model != "" {
		if !modelID.MatchString(m.Model) {
			return obj{"error": "请选择有效的模型。"}
		}
		args = append(args, "--model", m.Model)
	}
	if m.Effort != "" {
		if !effortID.MatchString(m.Effort) {
			return obj{"error": "请选择有效的推理强度。"}
		}
		args = append(args, "-c", "model_reasoning_effort="+m.Effort)
	}
	if len(m.Images) > 4 {
		return obj{"error": "每次最多添加 4 张图片。"}
	}
	if m.DiagramImage != "" {
		m.Images = append([]string{m.DiagramImage}, m.Images...)
	}
	if len(m.Images) > 0 {
		tmp, err := os.MkdirTemp("", "drawio-images-")
		if err != nil {
			return obj{"error": "无法创建图片临时目录。"}
		}
		defer os.RemoveAll(tmp)
		for i, encoded := range m.Images {
			if len(encoded) > 2097152 {
				return obj{"error": "图片过大，请裁剪后重试。"}
			}
			image, err := base64.StdEncoding.DecodeString(encoded)
			if err != nil || len(image) < 16 {
				return obj{"error": "图片数据无效。"}
			}
			ext := ".png"
			if bytes.HasPrefix(image, []byte{255, 216, 255}) {
				ext = ".jpg"
			} else if !bytes.HasPrefix(image, []byte("\x89PNG\r\n\x1a\n")) {
				return obj{"error": "图片格式无效。"}
			}
			path := filepath.Join(tmp, string(rune('a'+i))+ext)
			if os.WriteFile(path, image, 0600) != nil {
				return obj{"error": "无法准备图片，请检查可用空间。"}
			}
			args = append(args, "--image", path)
		}
	}
	args = append(args, "--skip-git-repo-check", "--ephemeral", "--sandbox", "read-only", "-c", "features.shell_tool=true", "-c", "web_search=live", "-c", "mcp_servers.cua_repl.enabled=false", "-c", "mcp_servers.node_repl.enabled=false", "-c", "mcp_servers.cannlab.enabled=false", "--json", "--output-schema", "schema.json", "-")
	cmd := c.command(ctx, dir, args...)
	cmd.Stdin = io.MultiReader(bytes.NewReader(instructions), strings.NewReader("\n"), bytes.NewReader(data))
	problem := &limited{max: 16384}
	cmd.Stderr = problem
	out, err := cmd.StdoutPipe()
	if err != nil || cmd.Start() != nil {
		return obj{"error": "无法启动本机 Codex。"}
	}
	var last string
	events := &limited{max: 16384}
	sc := bufio.NewScanner(out)
	sc.Buffer(nil, 2000000)
	for sc.Scan() {
		var event struct {
			Type string
			Item cliItem
		}
		if json.Unmarshal(sc.Bytes(), &event) != nil {
			continue
		}
		if event.Type == "item.completed" || event.Type == "item.started" {
			done := event.Type == "item.completed"
			if done && event.Item.Type == "agent_message" {
				last = event.Item.Text
			}
			if m.Progress {
				if update := event.Item.update(done); update != nil {
					select {
					case progress <- update:
					case <-ctx.Done():
					}
				}
			}
		}
		if event.Type == "turn.failed" || event.Type == "error" {
			events.Write(sc.Bytes())
		}
	}
	if sc.Err() != nil {
		_, _ = io.Copy(io.Discard, out)
	}
	err = cmd.Wait()
	var a answer
	if err == nil && sc.Err() == nil && json.Unmarshal([]byte(last), &a) == nil && a.Changes != nil && a.Reply != "" {
		if m.Mode == "ask" {
			a.Changes = []json.RawMessage{}
		}
		return a
	}
	reason := strings.ToLower(problem.String() + events.String())
	if strings.Contains(reason, "429") || strings.Contains(reason, "usage limit") {
		return obj{"error": "Codex 用量或频率受限，请稍后重试。"}
	}
	if strings.Contains(reason, "401") || strings.Contains(reason, "unauthorized") {
		return obj{"error": "请检查本机 Codex 授权状态。"}
	}
	return obj{"error": "没有收到有效建议，请检查 Codex CLI 版本、网络和模型配置。"}
}

func send(w io.Writer, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if len(b) > limit {
		b = []byte(`{"error":"结果过长，请缩小修改范围。"}`)
	}
	if err = binary.Write(w, binary.LittleEndian, uint32(len(b))); err != nil {
		return err
	}
	_, err = w.Write(b)
	return err
}
func readMessages(r io.Reader, in chan<- request, done <-chan struct{}) {
	defer close(in)
	for {
		var n uint32
		if binary.Read(r, binary.LittleEndian, &n) != nil || n == 0 || n > inputLimit {
			return
		}
		buf := make([]byte, n)
		if _, err := io.ReadFull(r, buf); err != nil {
			return
		}
		var m request
		if json.Unmarshal(buf, &m) != nil {
			return
		}
		select {
		case in <- m:
		case <-done:
			return
		}
	}
}
func serve(dir string, r io.Reader, w io.Writer) error {
	var c config
	b, err := os.ReadFile(filepath.Join(dir, "launcher.json"))
	if err != nil || json.Unmarshal(b, &c) != nil {
		return send(w, obj{"error": "请打开 Mac 安装器修复本机连接。"})
	}
	in := make(chan request)
	done := make(chan struct{})
	defer close(done)
	go readMessages(r, in, done)
	var result chan any
	progress := make(chan obj)
	var cancel context.CancelFunc
	stop := func() {
		if cancel != nil {
			cancel()
			<-result
			cancel = nil
			result = nil
		}
	}
	defer stop()
	ready := false
	for {
		var reply any
		select {
		case update := <-progress:
			reply = update
		case reply = <-result:
			cancel()
			cancel = nil
			result = nil
		case m, ok := <-in:
			if !ok {
				return nil
			}
			switch {
			case m.Type == "cancel":
				stop()
				reply = obj{"cancelled": true}
			case result != nil:
				reply = obj{"error": "请等待当前请求完成。"}
			case m.Type == "ping":
				err := c.probe(dir, false)
				ready = err == nil
				if ready {
					reply = obj{"ready": true}
					if m.Capabilities {
					reply = obj{"ready": true, "imageInput": true, "diagramImage": true, "visualReview": true, "models": models()}
					}
				} else {
					reply = obj{"error": err.Error()}
				}
			case m.Type == "ask" && ready:
				ctx, abort := context.WithCancel(context.Background())
				cancel = abort
				result = make(chan any, 1)
				go func(ch chan any) { ch <- c.query(ctx, dir, m, progress) }(result)
				continue
			default:
				reply = obj{"error": "请先重新连接本机 Codex。"}
			}
		}
		if err := send(w, reply); err != nil {
			return err
		}
	}
}
