package main

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

const (
	defaultUpdateRepo   = "IronManCantFix/bowel_fn"
	updateRepoEnv       = "BOWEL_UPDATE_REPO"
	updateMirrorEnv     = "BOWEL_UPDATE_MIRROR"
	maxChecksumsBytes   = 64 << 10  // 64 KiB
	maxReleaseAssetSize = 128 << 20 // 128 MiB
	maxExtractedBinSize = 128 << 20 // 128 MiB
)

var (
	fnosUpdateAPIBase = "https://api.github.com"
	fnosUpdateExePath = func() (string, error) {
		exe, err := os.Executable()
		if err != nil {
			return "", err
		}
		if resolved, err := filepath.EvalSymlinks(exe); err == nil {
			return resolved, nil
		}
		return exe, nil
	}
	fnosUpdateRestart = func(a *App, exe string) {
		time.Sleep(400 * time.Millisecond)
		log.Printf("update: shutting down before exec %s", exe)
		a.shutdown()
		execSelfReplace(exe)
	}
	fnosUpdateRunning atomic.Bool
)

// WebUpdateCheck is returned by GET /api/update/check.
type WebUpdateCheck struct {
	Current       string `json:"current"`
	Latest        string `json:"latest"`
	Tag           string `json:"tag"`
	HasUpdate     bool   `json:"hasUpdate"`
	Notes         string `json:"notes,omitempty"`
	PublishedAt   string `json:"publishedAt,omitempty"`
	ReleaseURL    string `json:"releaseUrl,omitempty"`
	FPKURL        string `json:"fpkUrl,omitempty"`
	CanSelfUpdate bool   `json:"canSelfUpdate"`
	AssetName     string `json:"assetName,omitempty"`
	Repo          string `json:"repo"`
}

type ghReleasePayload struct {
	TagName     string `json:"tag_name"`
	Body        string `json:"body"`
	HTMLURL     string `json:"html_url"`
	PublishedAt string `json:"published_at"`
	Assets      []struct {
		Name               string `json:"name"`
		BrowserDownloadURL string `json:"browser_download_url"`
	} `json:"assets"`
}

func (s *webServer) registerUpdateAPI(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/update/check", s.handleUpdateCheck)
	mux.HandleFunc("POST /api/update/apply", s.handleUpdateApply)
}

func updateRepo() string {
	if r := strings.TrimSpace(os.Getenv(updateRepoEnv)); r != "" {
		return strings.Trim(r, "/")
	}
	return defaultUpdateRepo
}

func applyMirrorPrefix(mirror, rawURL string) (string, error) {
	m := strings.TrimSpace(mirror)
	if m == "" {
		return rawURL, nil
	}
	u, err := url.Parse(m)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		return "", fmt.Errorf("无效的加速镜像地址: %q（需为 http:// 或 https://）", m)
	}
	return strings.TrimRight(m, "/") + "/" + rawURL, nil
}

func expectedUpdateAssets() (binAsset, fpkSuffix string) {
	arch := runtime.GOARCH
	plat := "x86"
	if arch == "arm64" {
		plat = "arm"
	}
	return fmt.Sprintf("bowel-linux-%s.tar.gz", arch), fmt.Sprintf("-%s.fpk", plat)
}

// isNewerRelease compares dotted numeric versions (e.g. 0.5.11 vs 0.5.11.1 or 0.5.12).
func isNewerRelease(current, latest string) bool {
	l := strings.TrimPrefix(strings.TrimSpace(latest), "v")
	if l == "" {
		return false
	}
	c := strings.TrimPrefix(strings.TrimSpace(current), "v")
	if c == "" || c == "dev" {
		return true
	}
	cParts := parseVersionNums(c)
	lParts := parseVersionNums(l)
	n := max(len(cParts), len(lParts))
	for i := 0; i < n; i++ {
		cv, lv := 0, 0
		if i < len(cParts) {
			cv = cParts[i]
		}
		if i < len(lParts) {
			lv = lParts[i]
		}
		if lv != cv {
			return lv > cv
		}
	}
	return false
}

func parseVersionNums(v string) []int {
	// Strip pre-release or build metadata suffixes if present.
	if i := strings.IndexAny(v, "-+"); i >= 0 {
		v = v[:i]
	}
	raw := strings.Split(v, ".")
	out := make([]int, 0, len(raw))
	for _, p := range raw {
		n, err := strconv.Atoi(p)
		if err != nil {
			out = append(out, 0)
		} else {
			out = append(out, n)
		}
	}
	return out
}

// fetchUpdateBytes tries downloading via Bowel's local proxy first (when core is running),
// falling back to a direct connection if the proxy is unavailable.
func (a *App) fetchUpdateBytes(ctx context.Context, rawURL string, maxBytes int64, timeout time.Duration) ([]byte, error) {
	doGet := func(proxyAddr string, t time.Duration) ([]byte, error) {
		tr := http.DefaultTransport.(*http.Transport).Clone()
		if proxyAddr != "" {
			u, err := url.Parse(proxyAddr)
			if err != nil {
				return nil, err
			}
			tr.Proxy = http.ProxyURL(u)
		} else {
			tr.Proxy = nil
		}
		client := &http.Client{Transport: tr, Timeout: t}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("User-Agent", "bowel-fnos/"+cliVersion())
		req.Header.Set("Accept", "application/vnd.github+json")
		resp, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("HTTP %d from %s", resp.StatusCode, rawURL)
		}
		data, err := io.ReadAll(io.LimitReader(resp.Body, maxBytes+1))
		if err != nil {
			return nil, err
		}
		if int64(len(data)) > maxBytes {
			return nil, fmt.Errorf("response exceeds limit of %d bytes", maxBytes)
		}
		return data, nil
	}

	if a.core.Status().State == "running" {
		if port := a.settings.Get().MixedPort; port > 0 {
			if data, err := doGet(fmt.Sprintf("http://127.0.0.1:%d", port), min(timeout, 20*time.Second)); err == nil {
				return data, nil
			}
		}
	}
	return doGet("", timeout)
}

func (a *App) fetchLatestRelease(ctx context.Context) (*ghReleasePayload, error) {
	endpoint := strings.TrimRight(fnosUpdateAPIBase, "/") + "/repos/" + updateRepo() + "/releases/latest"
	raw, err := a.fetchUpdateBytes(ctx, endpoint, 512<<10, 15*time.Second)
	if err != nil {
		return nil, fmt.Errorf("查询 GitHub 最新版本失败: %w", err)
	}
	var rel ghReleasePayload
	if err := json.Unmarshal(raw, &rel); err != nil {
		return nil, fmt.Errorf("解析 GitHub Release 失败: %w", err)
	}
	if strings.TrimSpace(rel.TagName) == "" {
		return nil, errors.New("GitHub Release 缺少 tag_name")
	}
	return &rel, nil
}

func (s *webServer) handleUpdateCheck(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()

	rel, err := s.app.fetchLatestRelease(ctx)
	if err != nil {
		writeErr(w, http.StatusBadGateway, err)
		return
	}
	binAsset, fpkSuffix := expectedUpdateAssets()
	var hasBin, hasSums bool
	var fpkURL string
	for _, asset := range rel.Assets {
		switch {
		case asset.Name == binAsset:
			hasBin = asset.BrowserDownloadURL != ""
		case asset.Name == "SHA256SUMS.txt":
			hasSums = asset.BrowserDownloadURL != ""
		case strings.HasSuffix(asset.Name, fpkSuffix):
			fpkURL = asset.BrowserDownloadURL
		}
	}
	cur := cliVersion()
	latest := strings.TrimPrefix(strings.TrimSpace(rel.TagName), "v")
	writeJSON(w, http.StatusOK, WebUpdateCheck{
		Current:       cur,
		Latest:        latest,
		Tag:           rel.TagName,
		HasUpdate:     isNewerRelease(cur, latest),
		Notes:         rel.Body,
		PublishedAt:   rel.PublishedAt,
		ReleaseURL:    rel.HTMLURL,
		FPKURL:        fpkURL,
		CanSelfUpdate: hasBin && hasSums,
		AssetName:     binAsset,
		Repo:          updateRepo(),
	})
}

func parseSHA256Line(sumsText, targetName string) (string, bool) {
	for _, line := range strings.Split(sumsText, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		name := strings.TrimPrefix(fields[1], "*")
		if name == targetName {
			return strings.ToLower(fields[0]), true
		}
	}
	return "", false
}

func extractBowelFromTarGz(tgzBytes []byte) ([]byte, error) {
	gr, err := gzip.NewReader(strings.NewReader(string(tgzBytes)))
	if err != nil {
		return nil, fmt.Errorf("解压更新包失败: %w", err)
	}
	defer gr.Close()

	tr := tar.NewReader(gr)
	for {
		hdr, err := tr.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("读取更新归档失败: %w", err)
		}
		if hdr.Typeflag != tar.TypeReg {
			continue
		}
		if filepath.Base(hdr.Name) != "bowel" || strings.Contains(hdr.Name, "..") {
			continue
		}
		bin, err := io.ReadAll(io.LimitReader(tr, maxExtractedBinSize+1))
		if err != nil {
			return nil, err
		}
		if len(bin) == 0 {
			return nil, errors.New("更新包中的 bowel 二进制为空")
		}
		if int64(len(bin)) > maxExtractedBinSize {
			return nil, errors.New("更新包中的 bowel 二进制超过体积限制")
		}
		return bin, nil
	}
	return nil, errors.New("更新包中未找到 bowel 可执行文件")
}

func (s *webServer) handleUpdateApply(w http.ResponseWriter, r *http.Request) {
	if !fnosUpdateRunning.CompareAndSwap(false, true) {
		writeErr(w, http.StatusConflict, errors.New("更新正在进行中，请稍候"))
		return
	}
	defer fnosUpdateRunning.Store(false)

	var body struct {
		Mirror string `json:"mirror"`
	}
	if err := decodeJSON(r, &body); err != nil && !errors.Is(err, io.EOF) {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	mirror := strings.TrimSpace(body.Mirror)
	if mirror == "" {
		mirror = strings.TrimSpace(os.Getenv(updateMirrorEnv))
	}

	ctx, cancel := context.WithTimeout(r.Context(), 120*time.Second)
	defer cancel()

	rel, err := s.app.fetchLatestRelease(ctx)
	if err != nil {
		writeErr(w, http.StatusBadGateway, err)
		return
	}
	binAsset, _ := expectedUpdateAssets()
	var binURL, sumsURL string
	for _, asset := range rel.Assets {
		if asset.Name == binAsset {
			binURL = asset.BrowserDownloadURL
		} else if asset.Name == "SHA256SUMS.txt" {
			sumsURL = asset.BrowserDownloadURL
		}
	}
	if binURL == "" || sumsURL == "" {
		writeErr(w, http.StatusBadGateway, fmt.Errorf("最新版本 %s 缺少 %s 或 SHA256SUMS.txt，请下载 .fpk 手动升级", rel.TagName, binAsset))
		return
	}

	sumsFetchURL, err := applyMirrorPrefix(mirror, sumsURL)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	binFetchURL, err := applyMirrorPrefix(mirror, binURL)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}

	sumsBytes, err := s.app.fetchUpdateBytes(ctx, sumsFetchURL, maxChecksumsBytes, 20*time.Second)
	if err != nil {
		writeErr(w, http.StatusBadGateway, fmt.Errorf("下载校验文件失败: %w", err))
		return
	}
	wantHash, ok := parseSHA256Line(string(sumsBytes), binAsset)
	if !ok || len(wantHash) != 64 {
		writeErr(w, http.StatusBadGateway, fmt.Errorf("SHA256SUMS.txt 中未找到 %s 的有效校验值", binAsset))
		return
	}

	tgzBytes, err := s.app.fetchUpdateBytes(ctx, binFetchURL, maxReleaseAssetSize, 90*time.Second)
	if err != nil {
		writeErr(w, http.StatusBadGateway, fmt.Errorf("下载更新包失败: %w", err))
		return
	}
	gotSum := sha256.Sum256(tgzBytes)
	gotHash := hex.EncodeToString(gotSum[:])
	if gotHash != wantHash {
		writeErr(w, http.StatusBadGateway, fmt.Errorf("更新包 SHA-256 校验不匹配（期望 %s，实际 %s）", wantHash[:12], gotHash[:12]))
		return
	}

	newBin, err := extractBowelFromTarGz(tgzBytes)
	if err != nil {
		writeErr(w, http.StatusBadGateway, err)
		return
	}

	exe, err := fnosUpdateExePath()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, fmt.Errorf("无法定位当前程序路径: %w", err))
		return
	}

	// Backup current binary before atomic replacement.
	if orig, err := os.ReadFile(exe); err == nil && len(orig) > 0 {
		_ = os.WriteFile(exe+".bak", orig, 0o755)
	}

	staged := exe + ".new"
	if err := os.WriteFile(staged, newBin, 0o755); err != nil {
		writeErr(w, http.StatusInternalServerError, fmt.Errorf("写入新版本二进制失败: %w", err))
		return
	}
	if err := os.Rename(staged, exe); err != nil {
		_ = os.Remove(staged)
		writeErr(w, http.StatusInternalServerError, fmt.Errorf("替换可执行文件失败: %w", err))
		return
	}

	latest := strings.TrimPrefix(strings.TrimSpace(rel.TagName), "v")
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"version":    latest,
		"tag":        rel.TagName,
		"restarting": true,
	})
	if f, ok := w.(http.Flusher); ok {
		f.Flush()
	}

	go fnosUpdateRestart(s.app, exe)
}
