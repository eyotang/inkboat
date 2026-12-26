package main

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

type request struct{ Token, Current, Expected string }

var output = json.NewEncoder(os.Stdout)

func emit(v any) {
	if output.Encode(v) != nil {
		os.Exit(1)
	}
}

func identify(exe string) (string, error) {
	dir := filepath.Dir(exe)
	switch runtime.GOOS {
	case "darwin":
		if runtime.GOARCH == "arm64" && strings.HasSuffix(exe, "/InkBoat.app/Contents/MacOS/InkBoat") && !strings.HasPrefix(exe, "/Volumes/") && !strings.Contains(exe, "/AppTranslocation/") {
			return "macos", nil
		}
	case "windows":
		if runtime.GOARCH == "amd64" && strings.EqualFold(filepath.Base(exe), "砚舟.exe") {
			files, _ := filepath.Glob(filepath.Join(dir, "unins*.exe"))
			if len(files) > 0 {
				return "windows", nil
			}
			return "", errors.New("便携版请从发布页下载新版 ZIP 并手动替换")
		}
	case "linux":
		if runtime.GOARCH == "amd64" && filepath.Base(exe) == "inkboat" {
			if dir == "/usr/lib/inkboat" {
				return "ubuntu", nil
			}
			if f, e := os.Lstat(filepath.Join(dir, ".inkboat-package")); e == nil && f.Mode().IsRegular() {
				return "omarchy", nil
			}
		}
	}
	return "", errors.New("请在已安装的砚舟中更新，或前往发布页手动安装")
}
func matches(path string, a artifact) bool {
	f, e := os.Open(path)
	if e != nil {
		return false
	}
	defer f.Close()
	h := sha256.New()
	n, e := io.Copy(h, io.LimitReader(f, a.Size+1))
	return e == nil && n == a.Size && hex.EncodeToString(h.Sum(nil)) == a.SHA256
}
func swap(app, next, backup string, launch func() error) error {
	if err := os.Rename(app, backup); err != nil {
		return err
	}
	if err := os.Rename(next, app); err != nil {
		_ = os.Rename(backup, app)
		return err
	}
	if err := launch(); err != nil {
		if os.Rename(app, next) == nil {
			_ = os.Rename(backup, app)
		}
		return err
	}
	return nil
}

type installPlan struct {
	apply   func() error
	cleanup func()
}

func prepare(platform, exe, file, version string, a artifact) (installPlan, error) {
	var plan installPlan
	dir := filepath.Dir(exe)
	switch platform {
	case "macos":
		app := filepath.Dir(filepath.Dir(dir))
		stage, err := os.MkdirTemp(filepath.Dir(app), ".InkBoat-")
		if err != nil {
			return plan, errors.New("无法写入应用所在目录，请从发布页手动更新")
		}
		next := filepath.Join(stage, "InkBoat.app")
		backup := filepath.Join(stage, "previous.app")
		plan.cleanup = func() {
			if _, err := os.Lstat(backup); os.IsNotExist(err) {
				os.RemoveAll(stage)
			}
		}
		if exec.Command("/usr/bin/ditto", "-x", "-k", file, stage).Run() != nil || exec.Command("/usr/bin/codesign", "--verify", "--deep", "--strict", next).Run() != nil {
			return plan, errors.New("应用包解压或签名检查失败")
		}
		for field, want := range map[string]string{"CFBundleIdentifier": "local.inkboat.nsh", "CFBundleShortVersionString": version} {
			v, err := exec.Command("/usr/bin/plutil", "-extract", field, "raw", filepath.Join(next, "Contents", "Info.plist")).Output()
			if err != nil || strings.TrimSpace(string(v)) != want {
				return plan, errors.New("应用标识或版本不符")
			}
		}
		plan.apply = func() error {
			err := swap(app, next, backup, func() error { return exec.Command("/usr/bin/open", app).Run() })
			if err == nil {
				os.RemoveAll(backup)
			}
			return err
		}
	case "windows":
		plan.apply = func() error {
			if !matches(file, a) {
				return errors.New("安装文件已变化")
			}
			return exec.Command(file, "/SILENT", "/NORESTART", "/DIR="+dir).Run()
		}
	case "ubuntu":
		if _, err := os.Stat("/usr/bin/pkexec"); err != nil {
			return plan, errors.New("缺少 pkexec，请手动安装 DEB")
		}
		plan.apply = func() error {
			if !matches(file, a) {
				return errors.New("安装文件已变化")
			}
			return exec.Command("/usr/bin/pkexec", "/usr/bin/dpkg", "-i", file).Run()
		}
	case "omarchy":
		stage := filepath.Dir(file)
		script := filepath.Join(stage, strings.TrimSuffix(a.Name, ".tar.gz"), "install.sh")
		if exec.Command("/usr/bin/tar", "-xzf", file, "-C", stage).Run() != nil {
			return plan, errors.New("无法解压更新包")
		}
		plan.apply = func() error {
			cmd := exec.Command("/bin/sh", script)
			cmd.Env = append(os.Environ(), "XDG_DATA_HOME="+filepath.Dir(dir))
			return cmd.Run()
		}
	default:
		return plan, errors.New("此系统请手动更新")
	}
	return plan, nil
}
func serve() error {
	if len(os.Args) != 2 {
		return errors.New("更新器缺少应用路径")
	}
	exe := os.Args[1]
	platform, err := identify(exe)
	if err != nil {
		return err
	}
	in := bufio.NewScanner(os.Stdin)
	var req request
	if !in.Scan() || json.Unmarshal(in.Bytes(), &req) != nil || !versions.MatchString(req.Current) {
		return errors.New("更新请求无效")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	instruction := make(chan bool, 1)
	go func() {
		install := in.Scan() && in.Text() == "install"
		if !install {
			cancel()
		}
		instruction <- install
	}()
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.ResponseHeaderTimeout = 15 * time.Second
	c := client{req.Token, &http.Client{Transport: transport, CheckRedirect: redirect}}
	m, a, path, err := c.check(ctx, platform, req.Current, req.Expected)
	if err != nil {
		return err
	}
	if req.Expected == "" {
		emit(map[string]any{"version": m.Version, "notes": m.Notes, "platform": platform, "size": a.Size})
		return nil
	}
	if path == "" || !newer(m.Version, req.Current) {
		return errors.New("没有可安装的新版本")
	}
	dir, err := os.MkdirTemp("", "inkboat-package-")
	if err != nil {
		return errors.New("无法准备下载目录")
	}
	defer os.RemoveAll(dir)
	file, err := c.download(ctx, dir, path, a, func(percent int) { emit(map[string]int{"percent": percent}) })
	if err != nil {
		return err
	}
	plan, err := prepare(platform, exe, file, m.Version, a)
	if plan.cleanup != nil {
		defer plan.cleanup()
	}
	if err != nil {
		return err
	}
	emit(map[string]bool{"ready": true})
	// A download or a crashed client alone must never trigger installation.
	if !<-instruction {
		return nil
	}
	// The native bridge holds the only writer until the host exits.
	if in.Scan() || in.Err() != nil {
		return nil
	}
	time.Sleep(750 * time.Millisecond)
	err = plan.apply()
	if platform != "macos" {
		_ = exec.Command(exe).Start()
	} else if err != nil {
		_ = exec.Command("/usr/bin/open", filepath.Dir(filepath.Dir(filepath.Dir(exe)))).Run()
	}
	return nil
}
func main() {
	if len(os.Args) == 2 && os.Args[1] == "--cli" {
		cliMain()
		return
	}
	if err := serve(); err != nil {
		emit(map[string]string{"error": err.Error()})
	}
}
