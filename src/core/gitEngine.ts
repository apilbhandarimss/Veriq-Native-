import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface GitFileChange {
  path: string;
  indexStatus: string;
  workTreeStatus: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
}

export interface GitRepoStatus {
  available: boolean;
  isRepo: boolean;
  repoRoot?: string;
  branch?: string;
  ahead?: number;
  behind?: number;
  changes: GitFileChange[];
  error?: string;
}

function runGit(cwd: string, args: string[], timeoutMs: number = 15000): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let done = false;
    const child = spawn("git", args, {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        child.kill("SIGKILL");
        resolve({ exitCode: 124, stdout, stderr: stderr + "\nGit command timed out." });
      }
    }, timeoutMs);

    child.stdout.on("data", (c: Buffer) => { stdout += c.toString("utf-8"); });
    child.stderr.on("data", (c: Buffer) => { stderr += c.toString("utf-8"); });
    child.on("error", (err) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve({ exitCode: 127, stdout, stderr: err.message });
      }
    });
    child.on("close", (code) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve({ exitCode: code ?? 0, stdout, stderr });
      }
    });
  });
}

export async function getGitStatus(projectDir: string): Promise<GitRepoStatus> {
  const probe = await runGit(projectDir, ["rev-parse", "--show-toplevel"]);
  if (probe.exitCode === 127) {
    return { available: false, isRepo: false, changes: [], error: "git is not installed on PATH." };
  }
  if (probe.exitCode !== 0) {
    return { available: true, isRepo: false, changes: [] };
  }

  const repoRoot = probe.stdout.trim();
  const [branchRes, statusRes, aheadRes] = await Promise.all([
    runGit(repoRoot, ["branch", "--show-current"]),
    runGit(repoRoot, ["status", "--porcelain=v1", "-uall"]),
    runGit(repoRoot, ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]),
  ]);

  let branch = branchRes.stdout.trim();
  if (!branch) {
    const headRes = await runGit(repoRoot, ["rev-parse", "--short", "HEAD"]);
    branch = headRes.exitCode === 0 ? `detached@${headRes.stdout.trim()}` : "HEAD";
  }

  let ahead = 0;
  let behind = 0;
  if (aheadRes.exitCode === 0) {
    const parts = aheadRes.stdout.trim().split(/\s+/);
    ahead = Number(parts[0]) || 0;
    behind = Number(parts[1]) || 0;
  }

  const changes: GitFileChange[] = [];
  for (const line of statusRes.stdout.split(/\r?\n/)) {
    if (!line || line.length < 4) continue;
    const x = line[0];
    const y = line[1];
    let filePath = line.slice(3).trim();
    if (filePath.includes(" -> ")) {
      filePath = filePath.split(" -> ").pop()!.trim();
    }
    if (filePath.startsWith('"') && filePath.endsWith('"')) {
      filePath = filePath.slice(1, -1);
    }
    const untracked = x === "?" && y === "?";
    const staged = !untracked && x !== " ";
    const unstaged = untracked || y !== " ";
    changes.push({
      path: filePath,
      indexStatus: x,
      workTreeStatus: y,
      staged,
      unstaged,
      untracked,
    });
  }

  return {
    available: true,
    isRepo: true,
    repoRoot,
    branch,
    ahead,
    behind,
    changes,
  };
}

export async function getGitDiff(projectDir: string, filePath: string, staged: boolean = false): Promise<{ diff: string }> {
  const status = await getGitStatus(projectDir);
  if (!status.isRepo || !status.repoRoot) {
    throw new Error("Not a Git repository.");
  }
  const args = staged ? ["diff", "--cached", "--", filePath] : ["diff", "--", filePath];
  const res = await runGit(status.repoRoot, args);
  if (res.stdout.trim()) {
    return { diff: res.stdout };
  }
  const full = path.resolve(status.repoRoot, filePath);
  if (full.startsWith(status.repoRoot + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile()) {
    const content = fs.readFileSync(full, "utf-8").slice(0, 32 * 1024);
    const lines = content.split(/\r?\n/).map((l) => `+${l}`).join("\n");
    return { diff: `--- /dev/null\n+++ b/${filePath}\n${lines}` };
  }
  return { diff: "(No diff output)" };
}

export async function gitStageFile(projectDir: string, filePath?: string): Promise<void> {
  const status = await getGitStatus(projectDir);
  if (!status.isRepo || !status.repoRoot) throw new Error("Not a Git repository.");
  const args = filePath ? ["add", "--", filePath] : ["add", "-A"];
  const res = await runGit(status.repoRoot, args);
  if (res.exitCode !== 0) throw new Error(res.stderr || "git add failed");
}

export async function gitUnstageFile(projectDir: string, filePath?: string): Promise<void> {
  const status = await getGitStatus(projectDir);
  if (!status.isRepo || !status.repoRoot) throw new Error("Not a Git repository.");
  const args = filePath ? ["reset", "HEAD", "--", filePath] : ["reset", "HEAD"];
  const res = await runGit(status.repoRoot, args);
  if (res.exitCode !== 0) throw new Error(res.stderr || "git reset failed");
}

export async function gitDiscardFile(projectDir: string, filePath: string): Promise<void> {
  const status = await getGitStatus(projectDir);
  if (!status.isRepo || !status.repoRoot) throw new Error("Not a Git repository.");
  const target = status.changes.find((c) => c.path === filePath);
  if (target?.untracked) {
    const full = path.resolve(status.repoRoot, filePath);
    if (full.startsWith(status.repoRoot + path.sep) && fs.existsSync(full)) {
      fs.rmSync(full, { recursive: true, force: true });
    }
    return;
  }
  const res = await runGit(status.repoRoot, ["checkout", "--", filePath]);
  if (res.exitCode !== 0) throw new Error(res.stderr || "git checkout failed");
}

export async function gitCommit(projectDir: string, message: string): Promise<{ output: string }> {
  const cleanMsg = String(message || "").trim();
  if (!cleanMsg) throw new Error("Commit message is required.");
  const status = await getGitStatus(projectDir);
  if (!status.isRepo || !status.repoRoot) throw new Error("Not a Git repository.");
  const res = await runGit(status.repoRoot, ["commit", "-m", cleanMsg]);
  if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout || "git commit failed");
  return { output: res.stdout || res.stderr || "Committed." };
}

export async function gitInitRepo(projectDir: string): Promise<{ output: string }> {
  const res = await runGit(projectDir, ["init"]);
  if (res.exitCode !== 0) throw new Error(res.stderr || "git init failed");
  return { output: res.stdout || "Initialized Git repository." };
}

export async function gitPullRepo(projectDir: string): Promise<{ output: string }> {
  const status = await getGitStatus(projectDir);
  if (!status.isRepo || !status.repoRoot) throw new Error("Not a Git repository.");
  const res = await runGit(status.repoRoot, ["pull"], 30000);
  if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout || "git pull failed");
  return { output: res.stdout || res.stderr || "Up to date." };
}

export async function gitPushRepo(projectDir: string): Promise<{ output: string }> {
  const status = await getGitStatus(projectDir);
  if (!status.isRepo || !status.repoRoot) throw new Error("Not a Git repository.");
  const res = await runGit(status.repoRoot, ["push"], 30000);
  if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout || "git push failed");
  return { output: res.stdout || res.stderr || "Pushed." };
}
