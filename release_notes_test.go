package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// The release notes are what a reader of the release sees; they are written
// from the commits the release holds, because the releases of this repository
// are made straight from a push and GitHub's own notes have nothing to say.
func TestReleaseNotesFromCommits(t *testing.T) {
	script := filepath.Join("scripts", "release-notes.py")
	info, err := os.Stat(script)
	if err != nil {
		t.Fatalf("stat release-notes.py: %v", err)
	}
	if info.Mode()&0o111 == 0 {
		t.Fatalf("release-notes.py is not executable: mode %o", info.Mode())
	}

	out, err := exec.Command("python3", script, "--version", "0.0.0-test", "--repo", "owner/name").CombinedOutput()
	if err != nil {
		t.Fatalf("release-notes.py failed: %v\n%s", err, out)
	}
	notes := string(out)

	// The notes are written for a reader of the release, in Chinese.
	if !strings.Contains(notes, "更新内容") {
		t.Errorf("the notes do not say what they are:\n%s", notes)
	}
	if !strings.Contains(notes, "全部改动") {
		t.Errorf("the notes do not link to the whole change:\n%s", notes)
	}
	// The link says which commits it is.
	if !strings.Contains(notes, "https://github.com/owner/name/") {
		t.Errorf("the notes do not link to the repository:\n%s", notes)
	}
}

// The notes must not be the one line GitHub gives when it has nothing to say:
// the whole change has to be written out.
func TestReleaseNotesAreMoreThanALink(t *testing.T) {
	script := filepath.Join("scripts", "release-notes.py")
	out, err := exec.Command("python3", script, "--version", "0.0.0-test", "--repo", "owner/name").CombinedOutput()
	if err != nil {
		t.Fatalf("release-notes.py failed: %v\n%s", err, out)
	}
	notes := string(out)
	if strings.TrimSpace(notes) == "" {
		t.Fatal("the notes are empty")
	}
	if strings.Contains(notes, "Full Changelog") && len(notes) < 200 {
		t.Errorf("the notes are only a link:\n%s", notes)
	}
	lines := 0
	for _, line := range strings.Split(notes, "\n") {
		if strings.TrimSpace(line) != "" {
			lines++
		}
	}
	if lines < 4 {
		t.Errorf("the notes have %d lines, too few to say anything:\n%s", lines, notes)
	}
}

// The notes are made of the commits' own words: a commit whose title says in
// Chinese that it changed something is written out in Chinese, and the kind
// of change it is becomes a heading of its own.
func TestReleaseNotesFollowTheCommits(t *testing.T) {
	script, err := filepath.Abs(filepath.Join("scripts", "release-notes.py"))
	if err != nil {
		t.Fatal(err)
	}

	repo, err := os.MkdirTemp("", "notes")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(repo)

	env := append(os.Environ(),
		"GIT_AUTHOR_NAME=Tester", "GIT_AUTHOR_EMAIL=t@example.com",
		"GIT_COMMITTER_NAME=Tester", "GIT_COMMITTER_EMAIL=t@example.com",
	)

	git := func(args ...string) {
		t.Helper()
		cmd := exec.Command("git", args...)
		cmd.Dir = repo
		cmd.Env = env
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}

	git("init", "-q")
	git("config", "user.email", "t@example.com")
	git("config", "user.name", "Tester")
	if err := os.WriteFile(filepath.Join(repo, "a.txt"), []byte("a"), 0o600); err != nil {
		t.Fatal(err)
	}
	git("add", "a.txt")
	git("commit", "-q", "-m", "feat(web-ui): 界面更好读，也不再显示过期信息")
	if err := os.WriteFile(filepath.Join(repo, "b.txt"), []byte("b"), 0o600); err != nil {
		t.Fatal(err)
	}
	git("add", "b.txt")
	git("commit", "-q", "-m", "fix(fnos): 修复打包后界面不更新的问题")

	cmd := exec.Command("python3", script, "--version", "0.0.0-test", "--repo", "owner/name")
	cmd.Dir = repo
	cmd.Env = env
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("release-notes.py failed: %v\n%s", err, out)
	}
	notes := string(out)

	// The commit's own words are what the reader sees.
	if !strings.Contains(notes, "界面更好读，也不再显示过期信息") {
		t.Errorf("the notes do not carry the commit's words:\n%s", notes)
	}
	if !strings.Contains(notes, "修复打包后界面不更新的问题") {
		t.Errorf("the notes do not carry the commit's words:\n%s", notes)
	}
	// The kind of change becomes a heading.
	if !strings.Contains(notes, "### 新增") || !strings.Contains(notes, "### 修复") {
		t.Errorf("the notes do not group the changes by kind:\n%s", notes)
	}
}

// The workflow must use the notes, not the notes GitHub makes on its own.
func TestReleaseWorkflowUsesOurNotes(t *testing.T) {
	wfBytes, err := os.ReadFile(filepath.Join(".github", "workflows", "fnos-release.yml"))
	if err != nil {
		t.Fatalf("read fnos-release.yml: %v", err)
	}
	wf := string(wfBytes)

	if !strings.Contains(wf, "release-notes.py") {
		t.Error("the workflow does not write the release notes")
	}
	if !strings.Contains(wf, "body_path: release-notes.md") {
		t.Error("the release does not use the notes that were written")
	}
	if strings.Contains(wf, "generate_release_notes: true") {
		t.Error("the release still uses GitHub's own notes, which say nothing here")
	}
}
