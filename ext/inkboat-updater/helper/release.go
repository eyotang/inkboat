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

const mirror = "https://app-update.bensetang.workers.dev/inkboat/latest.json"
const releases = "https://github.com/eyotang/inkboat/releases/"
const maxPackage = 2 << 30

var versions = regexp.MustCompile(`^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$`)
var suffix = map[string]string{"macos": "macos-arm64.zip", "windows": "windows-x64-setup.exe", "ubuntu": "ubuntu-amd64.deb", "omarchy": "omarchy-x64.tar.gz"}

type artifact struct {
	Name, SHA256 string
	Size         int64
}
type manifest struct {
	Version, Notes string
	Platforms      map[string]artifact
}
type client struct {
	http *http.Client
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
	host := req.URL.Host
	if len(via) > 4 || req.URL.Scheme != "https" || req.URL.User != nil || !(host == "release-assets.githubusercontent.com" || host == "objects.githubusercontent.com" || host == "github.com") {
		return errors.New("更新下载地址无效")
	}
	return nil
}
func (c client) get(ctx context.Context, path string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", path, nil)
	if err != nil {
		return nil, errors.New("更新地址无效")
	}
	req.Header.Set("User-Agent", "InkBoat-Updater")
	req.Header.Set("Accept", "application/octet-stream")
	res, err := c.http.Do(req)
	if err != nil {
		return nil, errors.New("无法连接更新服务，请检查网络后重试")
	}
	if res.StatusCode == 200 {
		return res.Body, nil
	}
	res.Body.Close()
	if res.StatusCode == 404 || res.StatusCode == 401 || res.StatusCode == 403 {
		return nil, errors.New("无法读取公开发行版，请稍后重试")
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
	ctx, cancel := context.WithTimeout(parent, 35*time.Second)
	defer cancel()
	var m manifest
	var a artifact
	// The mirror serves the exact stable release bytes. Only fall back on
	// transport errors. Never retry a failed signature against another source.
	probe, stop := context.WithTimeout(ctx, 5*time.Second)
	raw, e := c.read(probe, mirror, 65536)
	stop()
	if e != nil && ctx.Err() == nil {
		raw, e = c.read(ctx, releases+"latest/download/latest.json", 65536)
	}
	if e != nil {
		return m, a, "", e
	}
	var header struct{ Version string }
	if json.Unmarshal(raw, &header) != nil || !versions.MatchString(header.Version) {
		return m, a, "", errors.New("更新清单版本无效")
	}
	target := header.Version
	if expected != "" && expected != target {
		return m, a, "", errors.New("发行版本已变化，请重新检查")
	}
	if !newer(target, current) {
		return manifest{Version: current}, a, "", nil
	}
	base := releases + "download/v" + target + "/"
	sig, e := c.read(ctx, base+"latest.json.sig", ed25519.SignatureSize)
	if e != nil {
		return m, a, "", e
	}
	m, a, e = verify(raw, sig, trustedKey, platform, target, current)
	if e != nil {
		return m, a, "", e
	}
	return m, a, base + a.Name, nil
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
