package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type mock func(*http.Request) (*http.Response, error)

func (m mock) RoundTrip(r *http.Request) (*http.Response, error) { return m(r) }
func TestSignedRelease(t *testing.T) {
	public, private, _ := ed25519.GenerateKey(rand.Reader)
	key, _ := x509.MarshalPKIXPublicKey(public)
	original := trustedKey
	defer func() { trustedKey = original }()
	trustedKey = base64.StdEncoding.EncodeToString(key)
	body := "new build"
	sum := sha256.Sum256([]byte(body))
	pkg := artifact{"InkBoat-1.10.0-macos-arm64.zip", hex.EncodeToString(sum[:]), int64(len(body))}
	raw, _ := json.Marshal(manifest{"1.10.0", "notes", map[string]artifact{"macos": pkg}})
	sig := ed25519.Sign(private, raw)
	base := releases + "download/v1.10.0/"
	fallback := releases + "latest/download/latest.json"
	responses := map[string]string{mirror: string(raw), base + "latest.json.sig": string(sig), base + pkg.Name: body}
	calls := 0
	c := client{&http.Client{Transport: mock(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.Header.Get("Authorization") != "" || r.URL.Host == "api.github.com" {
			t.Fatal("unexpected authentication or API request")
		}
		if r.URL.String() == mirror && responses[mirror] == "" {
			return nil, errors.New("offline")
		}
		data, ok := responses[r.URL.String()]
		if !ok {
			t.Fatal("untrusted asset URL")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(data))}, nil
	})}}
	ctx := context.Background()
	m, a, path, err := c.check(ctx, "macos", "1.9.9", "1.10.0")
	if err != nil || a != pkg || m.Version != "1.10.0" || path != base+pkg.Name || calls != 2 {
		t.Fatal(err, m, a, path)
	}
	last := 0
	file, err := c.download(ctx, t.TempDir(), path, a, func(p int) { last = p })
	if err != nil || last != 100 || !matches(file, a) {
		t.Fatal("download", err)
	}
	responses[path] = "new build!"
	if _, err = c.download(ctx, t.TempDir(), path, a, func(int) {}); err == nil {
		t.Fatal("oversize accepted")
	}
	responses[path] = "bad build"
	if _, err = c.download(ctx, t.TempDir(), path, a, func(int) {}); err == nil {
		t.Fatal("corrupt package accepted")
	}
	if _, _, _, err = c.check(ctx, "windows", "1.9.9", ""); err == nil {
		t.Fatal("foreign package")
	}
	if _, _, _, err = c.check(ctx, "macos", "1.9.9", "1.10.1"); err == nil {
		t.Fatal("version changed")
	}
	if _, _, err = verify(raw, sig, trustedKey, "macos", "1.10.0", "1.10.0"); err == nil {
		t.Fatal("replay")
	}
	calls = 0
	if _, _, path, e := c.check(ctx, "macos", "1.10.0", ""); e != nil || path != "" || calls != 1 {
		t.Fatal("same version should use only mirror")
	}
	responses[fallback] = string(raw)
	responses[mirror] = ""
	if _, _, path, e := c.check(ctx, "macos", "1.9.9", ""); e != nil || path != base+pkg.Name {
		t.Fatal("anonymous fallback", e)
	}
	responses[mirror] = `{"version":"../../other"}`
	if _, _, _, e := c.check(ctx, "macos", "1.9.9", ""); e == nil {
		t.Fatal("invalid release path")
	}
	responses[mirror] = strings.Replace(string(raw), "notes", "edited", 1)
	if _, _, _, err = c.check(ctx, "macos", "1.9.9", ""); err == nil {
		t.Fatal("invalid signature accepted")
	}
}
func TestRedirect(t *testing.T) {
	r, _ := http.NewRequest("GET", "https://release-assets.githubusercontent.com/path", nil)
	r.Header.Set("Authorization", "Bearer secret")
	if redirect(r, nil) != nil || r.Header.Get("Authorization") != "" {
		t.Fatal("token leak")
	}
	r.URL.Host = "example.com"
	if redirect(r, nil) == nil {
		t.Fatal("foreign redirect")
	}
}
func TestRollback(t *testing.T) {
	d := t.TempDir()
	app := filepath.Join(d, "app")
	next := filepath.Join(d, "next")
	backup := filepath.Join(d, "backup")
	os.WriteFile(app, []byte("old"), 0600)
	os.WriteFile(next, []byte("new"), 0600)
	if swap(app, next, backup, func() error { return errors.New("launch failed") }) == nil {
		t.Fatal("ignored launch failure")
	}
	if b, _ := os.ReadFile(app); string(b) != "old" {
		t.Fatal("failed recovery")
	}
	if swap(app, next, backup, func() error { return nil }) != nil {
		t.Fatal("cannot upgrade")
	}
	if b, _ := os.ReadFile(app); string(b) != "new" {
		t.Fatal("wrong version")
	}
}

// Optional real-package preflight. The test never opens or replaces an app.
func TestMacPackage(t *testing.T) {
	file := os.Getenv("INKBOAT_TEST_MAC_ZIP")
	if file == "" {
		t.Skip("set INKBOAT_TEST_MAC_ZIP for packaged app validation")
	}
	version := os.Getenv("INKBOAT_TEST_VERSION")
	root := t.TempDir()
	exe := filepath.Join(root, "InkBoat.app", "Contents", "MacOS", "InkBoat")
	platform, err := identify(exe)
	if err != nil {
		t.Fatal(err)
	}
	plan, err := prepare(platform, exe, file, version, artifact{})
	if plan.cleanup != nil {
		defer plan.cleanup()
	}
	if err != nil {
		t.Fatal(err)
	}
	if plan.apply == nil {
		t.Fatal("no installer")
	}
}
