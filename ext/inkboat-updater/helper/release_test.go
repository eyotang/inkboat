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
	latest, _ := json.Marshal(release{Tag: "v1.10.0", Assets: []asset{{"latest.json", 1, int64(len(raw))}, {"latest.json.sig", 2, 64}, {pkg.Name, 3, pkg.Size}}})
	responses := map[string]string{"latest": string(latest), "assets/1": string(raw), "assets/2": string(sig), "assets/3": body}
	c := client{"test", &http.Client{Transport: mock(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Authorization") != "Bearer test" || !strings.HasPrefix(r.URL.String(), api) {
			t.Fatal("unexpected credential destination")
		}
		data, ok := responses[strings.TrimPrefix(r.URL.String(), api)]
		if !ok {
			t.Fatal("untrusted asset URL")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(data))}, nil
	})}}
	ctx := context.Background()
	m, a, path, err := c.check(ctx, "macos", "1.9.9", "1.10.0")
	if err != nil || a != pkg || m.Version != "1.10.0" || path != "assets/3" {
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
	responses["assets/1"] = strings.Replace(string(raw), "notes", "edited", 1)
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
