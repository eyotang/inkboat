package main

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

//go:embed update.pub
var trustedKey string

const api = "https://api.github.com/repos/eyotang/inkboat/releases/"
const maxPackage = 2 << 30

var versions = regexp.MustCompile(`^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$`)
var suffix = map[string]string{"macos": "macos-arm64.zip", "windows": "windows-x64-setup.exe", "ubuntu": "ubuntu-amd64.deb", "omarchy": "omarchy-x64.tar.gz"}

type asset struct {
	Name string
	ID   int64
	Size int64
}
type release struct {
	Tag               string `json:"tag_name"`
	Assets            []asset
	Draft, Prerelease bool
}
type artifact struct {
	Name, SHA256 string
	Size         int64
}
type manifest struct {
	Version, Notes string
	Platforms      map[string]artifact
}
type client struct {
	token string
	http  *http.Client
}

func newer(v, base string) bool {
	if !versions.MatchString(v) || !versions.MatchString(base) {
		return false
	}
	b := strings.Split(base, ".")
	for i, n := range strings.Split(v, ".") {
		x, _ := strconv.Atoi(n)
		y, _ := strconv.Atoi(b[i])
		if x != y {
			return x > y
		}
	}
	return false
}
func redirect(req *http.Request, via []*http.Request) error {
	req.Header.Del("Authorization")
	host := req.URL.Hostname()
	if len(via) > 4 || req.URL.Scheme != "https" || req.URL.User != nil || !(host == "release-assets.githubusercontent.com" || host == "objects.githubusercontent.com" || host == "github.com") {
		return errors.New("更新下载地址无效")
	}
	return nil
}
func (c client) get(ctx context.Context, path string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", api+path, nil)
	if err != nil {
		return nil, errors.New("更新地址无效")
	}
	req.Header.Set("User-Agent", "InkBoat-Updater")
	req.Header.Set("Accept", "application/vnd.github+json")
	if strings.HasPrefix(path, "assets/") {
		req.Header.Set("Accept", "application/octet-stream")
	}
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, errors.New("无法连接 GitHub，请检查网络后重试")
	}
	if res.StatusCode == 200 {
		return res.Body, nil
	}
	res.Body.Close()
	if res.StatusCode == 404 || res.StatusCode == 401 || res.StatusCode == 403 {
		return nil, errors.New("无法读取发行版，请检查 GitHub 仓库只读权限或访问限额")
	}
	return nil, fmt.Errorf("更新请求失败（HTTP %d）", res.StatusCode)
}
func (c client) read(ctx context.Context, path string, max int64) ([]byte, error) {
	r, e := c.get(ctx, path)
	if e != nil {
		return nil, e
	}
	defer r.Close()
	b, e := io.ReadAll(io.LimitReader(r, max+1))
	if e != nil || int64(len(b)) > max {
		return nil, errors.New("更新清单过大或不完整")
	}
	return b, nil
}
func (r release) lookup(name string, max int64) (string, error) {
	for _, a := range r.Assets {
		if a.Name == name && a.ID > 0 && a.Size > 0 && a.Size <= max {
			return "assets/" + strconv.FormatInt(a.ID, 10), nil
		}
	}
	return "", errors.New("此版本缺少更新文件，请查看发布页")
}
func verify(raw, sig []byte, key, platform, target, current string) (manifest, artifact, error) {
	var m manifest
	bad := errors.New("更新签名或版本校验失败，已阻止安装")
	der, e := base64.StdEncoding.DecodeString(strings.TrimSpace(key))
	if e != nil {
		return m, artifact{}, bad
	}
	pub, e := x509.ParsePKIXPublicKey(der)
	k, ok := pub.(ed25519.PublicKey)
	if e != nil || !ok || !ed25519.Verify(k, raw, sig) || json.Unmarshal(raw, &m) != nil || m.Version != target || !newer(target, current) {
		return m, artifact{}, bad
	}
	a, ok := m.Platforms[platform]
	digest, e := hex.DecodeString(a.SHA256)
	if !ok || suffix[platform] == "" || a.Name != "InkBoat-"+target+"-"+suffix[platform] || a.Size <= 0 || a.Size > maxPackage || e != nil || len(digest) != sha256.Size {
		return m, a, bad
	}
	return m, a, nil
}
func (c client) check(parent context.Context, platform, current, expected string) (manifest, artifact, string, error) {
	ctx, cancel := context.WithTimeout(parent, 15*time.Second)
	defer cancel()
	var m manifest
	var a artifact
	var r release
	b, e := c.read(ctx, "latest", 2<<20)
	if e != nil {
		return m, a, "", e
	}
	if json.Unmarshal(b, &r) != nil || r.Draft || r.Prerelease || !strings.HasPrefix(r.Tag, "v") || !versions.MatchString(r.Tag[1:]) {
		return m, a, "", errors.New("发行版本无效")
	}
	target := r.Tag[1:]
	if expected != "" && expected != target {
		return m, a, "", errors.New("发行版本已变化，请重新检查")
	}
	if !newer(target, current) {
		return manifest{Version: current}, a, "", nil
	}
	fetch := func(name string, n int64) ([]byte, error) {
		path, e := r.lookup(name, n)
		if e != nil {
			return nil, e
		}
		return c.read(ctx, path, n)
	}
	raw, e := fetch("latest.json", 65536)
	if e != nil {
		return m, a, "", e
	}
	sig, e := fetch("latest.json.sig", 64)
	if e != nil {
		return m, a, "", e
	}
	m, a, e = verify(raw, sig, trustedKey, platform, target, current)
	if e != nil {
		return m, a, "", e
	}
	path, e := r.lookup(a.Name, a.Size)
	return m, a, path, e
}
func (c client) download(parent context.Context, dir, path string, a artifact, progress func(int)) (string, error) {
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	timer := time.AfterFunc(120*time.Second, cancel)
	defer timer.Stop()
	r, e := c.get(ctx, path)
	if e != nil {
		return "", e
	}
	defer r.Close()
	file := filepath.Join(dir, a.Name)
	f, e := os.OpenFile(file, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if e != nil {
		return "", errors.New("无法创建更新文件")
	}
	defer f.Close()
	hash := sha256.New()
	w := io.MultiWriter(f, hash)
	var size int64
	last := -1
	buf := make([]byte, 128*1024)
	for {
		n, err := r.Read(buf)
		if n > 0 {
			timer.Reset(120 * time.Second)
			size += int64(n)
			if size > a.Size {
				return "", errors.New("更新包大小异常")
			}
			if _, e = w.Write(buf[:n]); e != nil {
				return "", errors.New("写入更新包失败，请检查磁盘空间")
			}
			p := int(100 * size / a.Size)
			if p != last {
				progress(p)
				last = p
			}
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", errors.New("下载中断，请重新下载")
		}
	}
	if f.Close() != nil || size != a.Size || hex.EncodeToString(hash.Sum(nil)) != a.SHA256 {
		return "", errors.New("更新包 SHA-256 校验失败")
	}
	return file, nil
}
