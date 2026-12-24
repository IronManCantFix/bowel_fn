package main

import (
	"encoding/json"
	"image/png"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestFnosTemplateValid(t *testing.T) {
	root := filepath.Join("fnos", "template")

	// 1. manifest must exist and carry official fnpack fields (no invalid arch key).
	manifestBytes, err := os.ReadFile(filepath.Join(root, "manifest"))
	if err != nil {
		t.Fatalf("read manifest: %v", err)
	}
	manifest := string(manifestBytes)
	for _, want := range []string{
		"appname",
		"= bowel",
		"= __VERSION__",
		"platform",
		"= __PLATFORM__",
		"maintainer_url",
		"= https://github.com/IronManCantFix/bowel_fn",
		"desktop_uidir",
		"desktop_applaunchname",
		"= bowel.Application",
	} {
		if !strings.Contains(manifest, want) {
			t.Errorf("manifest missing %q", want)
		}
	}
	if strings.Contains(manifest, "\narch ") || strings.Contains(manifest, "\narch=") {
		t.Errorf("manifest must not include non-standard arch key; use platform only")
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

	// 4. app/ui/config strict JSON with bowel.Application entry matching desktop_applaunchname.
	uiBytes, err := os.ReadFile(filepath.Join(root, "app", "ui", "config"))
	if err != nil {
		t.Fatalf("read ui/config: %v", err)
	}
	var uiCfg struct {
		URL map[string]struct {
			Title         string `json:"title"`
			Type          string `json:"type"`
			Protocol      string `json:"protocol"`
			Port          string `json:"port"`
			URL           string `json:"url"`
			GatewayPrefix string `json:"gatewayPrefix"`
			GatewaySocket string `json:"gatewaySocket"`
		} `json:".url"`
	}
	if err := json.Unmarshal(uiBytes, &uiCfg); err != nil {
		t.Fatalf("ui/config invalid JSON: %v", err)
	}
	entry, ok := uiCfg.URL["bowel.Application"]
	if !ok {
		t.Fatalf("ui/config missing .url[\"bowel.Application\"]")
	}
	if entry.Type != "iframe" || entry.Port != "" || entry.URL != "/app/bowel/" || entry.GatewayPrefix != "/app/bowel" || entry.GatewaySocket != "app.sock" {
		t.Fatalf("unexpected ui/config entry: %+v", entry)
	}

	// 5. cmd lifecycle scripts exist, are executable, and pass POSIX sh syntax check.
	hooks := []string{
		"main",
		"install_init",
		"install_callback",
		"uninstall_init",
		"uninstall_callback",
		"upgrade_init",
		"upgrade_callback",
		"config_init",
		"config_callback",
	}
	for _, name := range hooks {
		p := filepath.Join(root, "cmd", name)
		info, err := os.Stat(p)
		if err != nil {
			t.Fatalf("stat cmd/%s: %v", name, err)
		}
		if info.Mode()&0o111 == 0 {
			t.Fatalf("cmd/%s is not executable: mode %o", name, info.Mode())
		}
		if out, err := exec.Command("sh", "-n", p).CombinedOutput(); err != nil {
			t.Fatalf("cmd/%s sh -n failed: %v\n%s", name, err, out)
		}
	}
	cmdMainBytes, err := os.ReadFile(filepath.Join(root, "cmd", "main"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(cmdMainBytes), "rotate_log") {
		t.Fatalf("cmd/main missing rotate_log helper for NAS log rotation")
	}
	if !strings.Contains(string(cmdMainBytes), "bowel.bak") {
		t.Fatalf("cmd/main missing automatic rollback to bowel.bak when updated binary fails to start")
	}

	// 6. Icons exist and match official fnpack dimensions (64x64 and 256x256).
	for _, ic := range []struct {
		path string
		size int
	}{
		{filepath.Join(root, "ICON.PNG"), 64},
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

	// 8. GitHub Actions fnOS release workflow must be valid YAML.
	wfBytes, err := os.ReadFile(filepath.Join(".github", "workflows", "fnos-release.yml"))
	if err != nil {
		t.Fatalf("read fnos-release.yml: %v", err)
	}
	var wf map[string]any
	if err := yaml.Unmarshal(wfBytes, &wf); err != nil {
		t.Fatalf("fnos-release.yml invalid YAML: %v", err)
	}
}
