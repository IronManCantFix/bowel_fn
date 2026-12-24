package main

import (
	"encoding/json"
	"image/png"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestFnosTemplateValid(t *testing.T) {
	root := filepath.Join("fnos", "template")

	// 1. manifest must exist and carry required placeholders.
	manifestBytes, err := os.ReadFile(filepath.Join(root, "manifest"))
	if err != nil {
		t.Fatalf("read manifest: %v", err)
	}
	manifest := string(manifestBytes)
	for _, want := range []string{"appname = bowel", "version = __VERSION__", "platform = __PLATFORM__", "desktop_uidir = ui", "service_port = 7898"} {
		if !strings.Contains(manifest, want) {
			t.Errorf("manifest missing %q", want)
		}
	}

	// 2. config/privilege strict JSON with run-as = root.
	privBytes, err := os.ReadFile(filepath.Join(root, "config", "privilege"))
	if err != nil {
		t.Fatalf("read privilege: %v", err)
	}
	var priv struct {
		Defaults struct {
			RunAs string `json:"run-as"`
		} `json:"defaults"`
	}
	if err := json.Unmarshal(privBytes, &priv); err != nil {
		t.Fatalf("privilege invalid JSON: %v", err)
	}
	if priv.Defaults.RunAs != "root" {
		t.Fatalf("privilege defaults.run-as = %q, want root", priv.Defaults.RunAs)
	}

	// 3. config/resource strict JSON.
	resBytes, err := os.ReadFile(filepath.Join(root, "config", "resource"))
	if err != nil {
		t.Fatalf("read resource: %v", err)
	}
	var res map[string]any
	if err := json.Unmarshal(resBytes, &res); err != nil {
		t.Fatalf("resource invalid JSON: %v", err)
	}

	// 4. app/ui/config strict JSON with iframe + gatewayPrefix + gatewaySocket.
	uiBytes, err := os.ReadFile(filepath.Join(root, "app", "ui", "config"))
	if err != nil {
		t.Fatalf("read ui/config: %v", err)
	}
	var uiCfg struct {
		URL map[string]struct {
			Title         string `json:"title"`
			Type          string `json:"type"`
			GatewayPrefix string `json:"gatewayPrefix"`
			GatewaySocket string `json:"gatewaySocket"`
			URL           string `json:"url"`
		} `json:".url"`
	}
	if err := json.Unmarshal(uiBytes, &uiCfg); err != nil {
		t.Fatalf("ui/config invalid JSON: %v", err)
	}
	entry, ok := uiCfg.URL["bowel.main"]
	if !ok {
		t.Fatalf("ui/config missing .url[\"bowel.main\"]")
	}
	if entry.Type != "iframe" || entry.GatewayPrefix != "/app/bowel" || entry.GatewaySocket != "app.sock" || entry.URL != "/app/bowel/" {
		t.Fatalf("unexpected ui/config entry: %+v", entry)
	}

	// 5. cmd/main executable and valid POSIX shell syntax.
	cmdMain := filepath.Join(root, "cmd", "main")
	info, err := os.Stat(cmdMain)
	if err != nil {
		t.Fatalf("stat cmd/main: %v", err)
	}
	if info.Mode()&0o111 == 0 {
		t.Fatalf("cmd/main is not executable: mode %o", info.Mode())
	}
	if out, err := exec.Command("sh", "-n", cmdMain).CombinedOutput(); err != nil {
		t.Fatalf("cmd/main sh -n failed: %v\n%s", err, out)
	}
	cmdMainBytes, err := os.ReadFile(cmdMain)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(cmdMainBytes), "rotate_log") {
		t.Fatalf("cmd/main missing rotate_log helper for NAS log rotation")
	}

	// 6. Icons exist and are valid PNGs with expected dimensions.
	for _, ic := range []struct {
		path string
		size int
	}{
		{filepath.Join(root, "ICON.PNG"), 128},
		{filepath.Join(root, "ICON_256.PNG"), 256},
		{filepath.Join(root, "app", "ui", "images", "icon_64.png"), 64},
		{filepath.Join(root, "app", "ui", "images", "icon_256.png"), 256},
	} {
		f, err := os.Open(ic.path)
		if err != nil {
			t.Fatalf("open %s: %v", ic.path, err)
		}
		cfg, err := png.DecodeConfig(f)
		_ = f.Close()
		if err != nil {
			t.Fatalf("decode PNG %s: %v", ic.path, err)
		}
		if cfg.Width != ic.size || cfg.Height != ic.size {
			t.Errorf("%s dimensions = %dx%d, want %dx%d", ic.path, cfg.Width, cfg.Height, ic.size, ic.size)
		}
	}

	// 7. scripts/build-fnos.sh executable and valid bash syntax.
	buildSh := filepath.Join("scripts", "build-fnos.sh")
	bInfo, err := os.Stat(buildSh)
	if err != nil {
		t.Fatalf("stat build-fnos.sh: %v", err)
	}
	if bInfo.Mode()&0o111 == 0 {
		t.Fatalf("build-fnos.sh is not executable: mode %o", bInfo.Mode())
	}
	if out, err := exec.Command("bash", "-n", buildSh).CombinedOutput(); err != nil {
		t.Fatalf("build-fnos.sh bash -n failed: %v\n%s", err, out)
	}
}
