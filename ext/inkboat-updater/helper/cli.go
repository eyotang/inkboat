package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"
)

// Only these fixed executables and arguments are reachable from the desktop.
// Never use a shell, a manuscript path, an API key supplied by the UI or argv for text.
type cliRequest struct{ Provider, Model, Prompt string }
type cliResult struct {
	Provider string   `json:"provider"`
	Models   []string `json:"models,omitempty"`
	Status   string   `json:"status,omitempty"`
	Text     string   `json:"text,omitempty"`
}

var modelID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,119}$`)

func safeID(id string) bool {
	return modelID.MatchString(id) && !strings.Contains(id, "://") && !strings.Contains(strings.ToLower(id), "cloud")
}
func cliPath(name string) string {
	home, _ := os.UserHomeDir()
	paths := []string{filepath.Join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin"}
	if runtime.GOOS == "windows" {
		paths = []string{filepath.Join(home, ".local", "bin"), filepath.Join(os.Getenv("LOCALAPPDATA"), "Programs", "cursor", "resources", "app", "bin")}
	}
	paths = append(paths, filepath.SplitList(os.Getenv("PATH"))...)
	if runtime.GOOS == "darwin" && name == "codex" {
		paths = append(paths, "/Applications/Codex.app/Contents/Resources")
	}
	for _, dir := range paths {
		if !filepath.IsAbs(dir) {
			continue
		}
		file := filepath.Join(dir, name)
		if runtime.GOOS == "windows" {
			file += ".exe"
		}
		if info, err := os.Stat(file); err == nil && info.Mode().IsRegular() && (runtime.GOOS == "windows" || info.Mode()&0111 != 0) {
			return file
		}
	}
	return ""
}
func program(provider string) string {
	switch provider {
	case "codexcli":
		return cliPath("codex")
	case "claudecli":
		return cliPath("claude")
	case "cursorcli":
		if p := cliPath("cursor-agent"); p != "" {
			return p
		}
		if p := cliPath("agent"); p != "" {
			real, _ := filepath.EvalSymlinks(p)
			if strings.Contains(strings.ToLower(real), "cursor") {
				return p
			}
		}
	}
	return ""
}

type boundedOutput struct{ buf bytes.Buffer }

func (b *boundedOutput) Write(p []byte) (int, error) {
	if b.buf.Len()+len(p) > 4<<20 {
		return 0, io.ErrShortBuffer
	}
	return b.buf.Write(p)
}
func invoke(ctx context.Context, path string, args []string, input string) (string, bool) {
	dir, err := os.MkdirTemp("", "inkboat-cli-")
	if err != nil {
		return "", false
	}
	defer os.RemoveAll(dir)
	cmd := exec.CommandContext(ctx, path, args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "NO_COLOR=1", "TERM=dumb", "PATH="+filepath.Dir(path)+string(os.PathListSeparator)+os.Getenv("PATH"))
	cmd.Stdin = strings.NewReader(input)
	cmd.WaitDelay = 2 * time.Second
	var buf boundedOutput
	cmd.Stdout = &buf
	err = cmd.Run()
	return buf.buf.String(), err == nil
}

var ansi = regexp.MustCompile("\\x1b" + `\[[0-9;?]*[a-zA-Z]`)

func catalog(provider, raw string) []string {
	var ids []string
	seen := map[string]bool{}
	add := func(s string) {
		if safeID(s) && !seen[s] && len(ids) < 512 {
			seen[s] = true
			ids = append(ids, s)
		}
	}
	switch provider {
	case "codexcli":
		var data struct {
			Models []struct{ Slug, Visibility string }
		}
		if json.Unmarshal([]byte(raw), &data) == nil {
			for _, m := range data.Models {
				if m.Visibility == "list" {
					add(m.Slug)
				}
			}
		}
	case "claudecli":
		for _, line := range strings.Split(raw, "\n") {
			var frame struct {
				Response struct {
					Response struct{ Models []struct{ Value string } }
				}
			}
			if json.Unmarshal([]byte(line), &frame) == nil {
				for _, m := range frame.Response.Response.Models {
					add(m.Value)
				}
			}
		}
	case "cursorcli":
		for _, line := range strings.Split(ansi.ReplaceAllString(raw, ""), "\n") {
			line = strings.TrimSpace(line)
			id, _, ok := strings.Cut(line, " - ")
			if ok {
				add(strings.TrimSpace(id))
			}
		}
	}
	return ids
}
func discover(ctx context.Context, provider string) cliResult {
	r := cliResult{Provider: provider, Status: "missing"}
	path := program(provider)
	if path == "" {
		return r
	}
	r.Status = "unavailable"
	switch provider {
	case "codexcli":
		r.Models = codexCatalog(ctx, path)
		if len(r.Models) > 0 {
			break
		}
		root := os.Getenv("CODEX_HOME")
		if !filepath.IsAbs(root) {
			home, _ := os.UserHomeDir()
			root = filepath.Join(home, ".codex")
		}
		if f, e := os.Open(filepath.Join(root, "models_cache.json")); e == nil {
			defer f.Close()
			if data, e := io.ReadAll(io.LimitReader(f, 16<<20)); e == nil {
				r.Models = catalog(provider, string(data))
			}
		}
	case "claudecli":
		raw, _ := invoke(ctx, path, []string{"-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--tools", "", "--strict-mcp-config", "--no-session-persistence"}, `{"type":"control_request","request_id":"inkboat","request":{"subtype":"initialize" }}`+"\n")
		r.Models = catalog(provider, raw)
	case "cursorcli":
		raw, ok := invoke(ctx, path, []string{"--list-models"}, "")
		if ok {
			r.Models = catalog(provider, raw)
		}
	}
	if len(r.Models) > 0 {
		r.Status = "ready"
	} else if ctx.Err() == nil && provider != "cursorcli" {
		r.Models = []string{"default"}
	}
	return r
}
func completeCLI(ctx context.Context, q cliRequest) cliResult {
	r := cliResult{Provider: q.Provider, Status: "failed"}
	path := program(q.Provider)
	if path == "" || !safeID(q.Model) || len(q.Prompt) > 2000000 || strings.TrimSpace(q.Prompt) == "" {
		return r
	}
	var args []string
	switch q.Provider {
	case "codexcli":
		args = []string{"exec", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only", "--ignore-user-config", "--json"}
	case "claudecli":
		args = []string{"-p", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--output-format", "text"}
	case "cursorcli":
		args = []string{"--print", "--mode", "ask", "--output-format", "text"}
	default:
		return r
	}
	if q.Model != "default" {
		args = append(args, "--model", q.Model)
	}
	if q.Provider == "codexcli" {
		args = append(args, "-")
	}
	raw, ok := invoke(ctx, path, args, q.Prompt)
	if ctx.Err() == context.DeadlineExceeded {
		r.Status = "timeout"
		return r
	}
	if !ok || ctx.Err() != nil {
		return r
	}
	if q.Provider == "codexcli" {
		var text string
		for _, line := range strings.Split(raw, "\n") {
			var event struct {
				Type string
				Item struct{ Type, Text string }
			}
			if json.Unmarshal([]byte(line), &event) == nil && event.Type == "item.completed" && event.Item.Type == "agent_message" {
				text = event.Item.Text
			}
		}
		raw = text
	}
	if strings.TrimSpace(raw) != "" {
		r.Text = strings.TrimSpace(raw)
		r.Status = "ok"
	}
	return r
}
func cliMain() {
	in := bufio.NewReader(io.LimitReader(os.Stdin, 12<<20))
	line, e := in.ReadBytes('\n')
	var q cliRequest
	if e != nil || json.Unmarshal(line, &q) != nil {
		return
	}
	deadline := 5 * time.Minute
	if q.Provider == "" {
		deadline = 12 * time.Second
	}
	ctx, cancel := context.WithTimeout(context.Background(), deadline)
	defer cancel()
	go func() { _, _ = in.ReadByte(); cancel() }()
	if q.Provider != "" {
		emit(completeCLI(ctx, q))
		return
	}
	providers := []string{"codexcli", "claudecli", "cursorcli"}
	rows := make([]cliResult, len(providers))
	var wg sync.WaitGroup
	for i, provider := range providers {
		wg.Add(1)
		go func() { defer wg.Done(); rows[i] = discover(ctx, provider) }()
	}
	wg.Wait()
	emit(rows)
}
