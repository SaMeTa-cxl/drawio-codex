package main

import (
	"bytes"
	"encoding/binary"
	"os"
	"path/filepath"
	"testing"
)

func TestFrames(t *testing.T) {
	for _, n := range []uint32{0, inputLimit + 1, 10} {
		var b bytes.Buffer
		binary.Write(&b, binary.LittleEndian, n)
		in := make(chan request, 1)
		readMessages(&b, in, make(chan struct{}))
		if _, ok := <-in; ok {
			t.Fatal("invalid frame accepted")
		}
	}
}
func TestCenter(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("PATH", "/usr/bin:/bin")
	t.Setenv("CODEX_HOME", filepath.Join(home, ".codex"))
	t.Setenv("CODEX_REFRESH_TOKEN_URL_OVERRIDE", "https://example.invalid/fixture")
	l := paths(home)
	bin := filepath.Join(home, ".local/bin/codex")
	os.MkdirAll(filepath.Dir(bin), 0700)
	os.WriteFile(bin, []byte("#!/bin/sh\nexit 0\n"), 0700)
	if c := l.detect(); !c.Managed || c.Launcher != "" {
		t.Fatal("plain launcher selected on managed device")
	}
	os.WriteFile(bin, []byte("#!/bin/sh\n# fixture: center-client.py\nexit 0\n"), 0700)
	if c := l.detect(); !c.Managed || c.Launcher != bin {
		t.Fatal("configured wrapper missing")
	}
}
func TestLimits(t *testing.T) {
	var b limited
	b.max = 10
	b.Write([]byte("abcdefghijklm"))
	b.Write([]byte("ab"))
	if b.String() != "abcdefghij" {
		t.Fatal("bound")
	}
}
