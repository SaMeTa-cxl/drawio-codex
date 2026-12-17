package main

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

//go:embed assets/*
var assets embed.FS

const hostName = "local.drawio.codex"
const exeName = "drawio-codex-host"

type layout struct {
	root      string
	manifests []string
}

func paths(home string) layout {
	support := filepath.Join(home, "Library", "Application Support")
	l := layout{root: filepath.Join(support, "DrawioCodex")}
	for _, browser := range []string{"Google/Chrome", "Microsoft Edge"} {
		l.manifests = append(l.manifests, filepath.Join(support, browser, "NativeMessagingHosts", hostName+".json"))
	}
	return l
}
func (l layout) host() string      { return filepath.Join(l.root, exeName) }
func (l layout) extension() string { return filepath.Join(l.root, "extension") }
func (l layout) stored() (c config) {
	data, _ := os.ReadFile(filepath.Join(l.root, "launcher.json"))
	json.Unmarshal(data, &c)
	return
}
func valid(file string) bool {
	if !filepath.IsAbs(file) || strings.ContainsAny(file, "\r\n:") {
		return false
	}
	st, err := os.Stat(file)
	return err == nil && st.Mode().IsRegular() && st.Mode().Perm()&0111 != 0
}
func wrapper(file string) bool {
	f, err := os.Open(file)
	if err != nil {
		return false
	}
	defer f.Close()
	b, _ := io.ReadAll(io.LimitReader(f, 65536))
	return !bytes.Contains(b, []byte{0}) && (bytes.Contains(b, []byte("center-client.py")) || bytes.Contains(b, []byte("center-launch.json")) || bytes.Contains(b, []byte("/opt/codex-center/")))
}
func managed() bool {
	if os.Getenv("CODEX_REFRESH_TOKEN_URL_OVERRIDE") != "" {
		return true
	}
	for _, dir := range []string{os.Getenv("CODEX_HOME"), filepath.Join(os.Getenv("HOME"), ".codex"), "/opt/codex-center"} {
		if dir == "" {
			continue
		}
		for _, name := range []string{"center-client.py", "center-launch.json", "center-client", "client.py"} {
			if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
				return true
			}
		}
	}
	return false
}
func (l layout) detect() config {
	stored := l.stored()
	home := os.Getenv("HOME")
	list := []string{stored.Launcher, filepath.Join(home, ".local/bin/codex"), filepath.Join(home, ".codex/bin/codex"), "/opt/homebrew/bin/codex", "/usr/local/bin/codex", filepath.Join(home, ".npm-global/bin/codex"), filepath.Join(home, ".volta/bin/codex"), filepath.Join(home, ".cargo/bin/codex")}
	for _, dir := range filepath.SplitList(os.Getenv("PATH")) {
		if filepath.IsAbs(dir) {
			list = append(list, filepath.Join(dir, "codex"))
		}
	}
	extra, _ := filepath.Glob(filepath.Join(home, ".nvm/versions/node/*/bin/codex"))
	list = append(list, extra...)
	for _, path := range list {
		if valid(path) && wrapper(path) {
			return config{path, true}
		}
	}
	if stored.Managed || managed() {
		return config{"", true}
	}
	for _, path := range list {
		if valid(path) {
			return config{path, false}
		}
	}
	return config{}
}
func (l layout) check() error {
	if s, err := os.Lstat(l.root); err == nil {
		if !s.IsDir() {
			return errors.New("安装目录已被占用。")
		}
		entries, e := os.ReadDir(l.root)
		if e != nil {
			return e
		}
		if len(entries) > 0 && l.stored().Launcher == "" {
			return errors.New("安装目录内已有其他文件，未覆盖。")
		}
	} else if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if st, err := os.Lstat(l.extension()); err == nil && !st.IsDir() {
		return errors.New("扩展目录不可用。")
	}
	for _, path := range l.manifests {
		data, err := os.ReadFile(path)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		var v struct {
			Name, Path string
			Origins    []string `json:"allowed_origins"`
		}
		if err != nil || json.Unmarshal(data, &v) != nil || v.Name != hostName || v.Path != l.host() || len(v.Origins) != 1 || v.Origins[0] != origin {
			return errors.New("浏览器已注册其他同名组件，请先从原安装目录卸载。")
		}
	}
	return nil
}
func atom(name string, data []byte, mode fs.FileMode) error {
	dir := filepath.Dir(name)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".drawio-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if err == nil {
		err = f.Chmod(mode)
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), name)
}
func (l layout) checkHost() error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, l.host(), origin)
	cmd.Dir = l.root
	var input bytes.Buffer
	send(&input, obj{"type": "ping"})
	cmd.Stdin = &input
	out, err := cmd.Output()
	var expected bytes.Buffer
	send(&expected, obj{"ready": true})
	if err != nil || !bytes.Equal(out, expected.Bytes()) {
		return errors.New("本机连接自检失败，请确认 Codex 启动器和登录状态。")
	}
	return nil
}
func (l layout) install(c config) (err error) {
	if err = l.check(); err != nil {
		return err
	}
	c.Managed = c.Managed || l.stored().Managed || managed() || wrapper(c.Launcher)
	if err = c.probe(filepath.Dir(c.Launcher), true); err != nil {
		return err
	}
	me, err := os.Executable()
	if err != nil {
		return err
	}
	program, err := os.ReadFile(me)
	if err != nil {
		return err
	}
	type change struct {
		path   string
		before []byte
		mode   fs.FileMode
	}
	var edits []change
	defer func() {
		if err == nil {
			return
		}
		for i := len(edits) - 1; i >= 0; i-- {
			x := edits[i]
			if x.mode == 0 {
				os.Remove(x.path)
			} else {
				atom(x.path, x.before, x.mode)
			}
		}
		os.Remove(l.extension())
		os.Remove(l.root)
	}()
	put := func(name string, b []byte, mode fs.FileMode) error {
		x := change{path: name}
		if info, e := os.Lstat(name); e == nil {
			if !info.Mode().IsRegular() {
				return errors.New("安装位置已有其他类型的文件。")
			}
			x.mode = info.Mode().Perm()
			x.before, e = os.ReadFile(name)
			if e != nil {
				return e
			}
		} else if !errors.Is(e, fs.ErrNotExist) {
			return e
		}
		if e := atom(name, b, mode); e != nil {
			return e
		}
		edits = append(edits, x)
		return nil
	}
	cfg, _ := json.Marshal(c)
	if err = put(filepath.Join(l.root, "launcher.json"), cfg, 0600); err != nil {
		return err
	}
	if err = put(l.host(), program, 0700); err != nil {
		return err
	}
	err = fs.WalkDir(assets, "assets", func(name string, entry fs.DirEntry, e error) error {
		if e != nil || entry.IsDir() || name == "assets/instructions.txt" {
			return e
		}
		data, e := assets.ReadFile(name)
		if e != nil {
			return e
		}
		return put(filepath.Join(l.root, strings.TrimPrefix(name, "assets/")), data, 0600)
	})
	if err != nil {
		return err
	}
	if err = l.checkHost(); err != nil {
		return err
	}
	m, _ := json.Marshal(obj{"name": hostName, "path": l.host(), "description": "Draw.io Codex", "type": "stdio", "allowed_origins": []string{origin}})
	for _, f := range l.manifests {
		if err = put(f, m, 0600); err != nil {
			return err
		}
	}
	return nil
}
func (l layout) uninstall() error {
	if err := l.check(); err != nil {
		return err
	}
	if l.stored().Launcher == "" {
		return errors.New("未找到本机安装记录。")
	}
	files := append([]string{}, l.manifests...)
	entries, _ := assets.ReadDir("assets/extension")
	for _, entry := range entries {
		files = append(files, filepath.Join(l.extension(), entry.Name()))
	}
	files = append(files, l.host(), filepath.Join(l.root, "schema.json"), filepath.Join(l.root, "launcher.json"))
	for _, path := range files {
		if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("无法移除组件 %s", filepath.Base(path))
		}
	}
	os.Remove(l.extension())
	os.Remove(l.root)
	return nil
}
