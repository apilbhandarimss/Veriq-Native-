const vscode = require("vscode");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-desktop",
  "build",
  "out",
  ".next",
  ".veriq_cache",
  "__pycache__",
  ".venv",
  "venv",
  "vendor",
]);

const SUPPORTED_EXTS = new Set([
  "c", "cc", "cpp", "cxx", "h", "hpp",
  "py", "js", "jsx", "ts", "tsx",
  "go", "rs", "java", "rb", "php", "sh", "env",
]);

const SECRET_PATTERNS = [
  { name: "AWS Access Key ID", re: /(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/, sev: vscode.DiagnosticSeverity.Error },
  { name: "GitHub Personal Access Token", re: /gh[pousr]_[A-Za-z0-9_]{36,255}/, sev: vscode.DiagnosticSeverity.Error },
  { name: "Google API / Gemini Key", re: /AIza[0-9A-Za-z\-_]{35}/, sev: vscode.DiagnosticSeverity.Error },
  { name: "Generic Private Key Header", re: /-----BEGIN (?:RSA|OPENSSH|DSA|EC|PGP)? PRIVATE KEY-----/, sev: vscode.DiagnosticSeverity.Error },
  { name: "Slack Bot/Webhook Token", re: /xox[baprs]-[0-9]{10,13}-[0-9]{10,13}-[a-zA-Z0-9]{24,32}/, sev: vscode.DiagnosticSeverity.Error },
  { name: "Hardcoded Password Assignment", re: /(?:password|passwd|pwd|secret_key|api_key)\s*=\s*['"][^'"]{8,}['"]/i, sev: vscode.DiagnosticSeverity.Warning },
];

let bundledServerProc = null;
let resolvedServerUrl = null;
let sidebarViewRef = null;

function resolveBundledRuntimeRoot(extensionPath) {
  const bundled = path.join(extensionPath, "veriq-runtime");
  if (fs.existsSync(path.join(bundled, "dist", "server.js"))) return bundled;
  const parentRoot = path.resolve(extensionPath, "..");
  if (fs.existsSync(path.join(parentRoot, "dist", "server.js"))) return parentRoot;
  return null;
}

function httpRequestJson(urlStr, method = "GET", payload = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const body = payload ? JSON.stringify(payload) : null;
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: body
          ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }
          : undefined,
      },
      (res) => {
        let data = "";
        res.on("data", (c) => { data += c; });
        res.on("end", () => {
          try {
            const parsed = data ? JSON.parse(data) : {};
            if (res.statusCode >= 400) {
              reject(new Error(parsed.error || `HTTP ${res.statusCode}`));
            } else {
              resolve(parsed);
            }
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function ensureVeriqServer(context) {
  const cfg = vscode.workspace.getConfiguration("veriq");
  const customUrl = String(cfg.get("serverUrl") || "").trim().replace(/\/+$/, "");
  if (customUrl) {
    resolvedServerUrl = customUrl;
    return resolvedServerUrl;
  }
  if (resolvedServerUrl && bundledServerProc && !bundledServerProc.killed) {
    return resolvedServerUrl;
  }
  if (!cfg.get("autoStartServer", true)) {
    return null;
  }
  const runtimeRoot = resolveBundledRuntimeRoot(context.extensionPath);
  if (!runtimeRoot) return null;

  const entry = path.join(runtimeRoot, "dist", "server.js");
  const cacheDir = context.globalStorageUri?.fsPath
    ? path.join(context.globalStorageUri.fsPath, ".veriq_cache")
    : path.join(runtimeRoot, ".veriq_cache");

  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [entry], {
      cwd: runtimeRoot,
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: "0",
        VERIQ_CACHE_DIR: cacheDir,
        ELECTRON_RUN_AS_NODE: "1",
      },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    bundledServerProc = proc;

    let settled = false;
    let errBuf = "";
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("Timed out starting bundled Veriq server.\n" + errBuf));
      }
    }, 15000);

    proc.stdout.on("data", (chunk) => {
      const m = chunk.toString("utf8").match(/Serving workspace editor at (http:\/\/[^\s]+)/);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolvedServerUrl = m[1];
        resolve(resolvedServerUrl);
      }
    });
    proc.stderr.on("data", (chunk) => { errBuf += chunk.toString("utf8"); });
    proc.on("exit", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Veriq server exited (${code}): ${errBuf}`));
      }
    });
  });
}

function makeDiag(lineIdx, lineText, severity, message, code, quickFixReplacement) {
  const startCol = Math.max(0, lineText.search(/\S/));
  const endCol = Math.max(startCol + 1, lineText.length);
  const range = new vscode.Range(lineIdx, startCol, lineIdx, endCol);
  const diag = new vscode.Diagnostic(range, message, severity);
  diag.source = "Veriq";
  diag.code = code;
  if (quickFixReplacement !== undefined) {
    diag._veriqFix = quickFixReplacement;
  }
  return diag;
}

function scanText(filePath, content) {
  const diags = [];
  const lines = content.split(/\r?\n/);
  const ext = path.extname(filePath).replace(/^\./, "").toLowerCase();

  lines.forEach((line, idx) => {
    const trimmed = line.trim().toLowerCase();
    if (trimmed.startsWith("#") && (trimmed.includes("dummy") || trimmed.includes("sample_only"))) return;
    for (const rule of SECRET_PATTERNS) {
      if (rule.re.test(line)) {
        diags.push(makeDiag(idx, line, rule.sev, `Hardcoded Secret Detected: ${rule.name}`, "veriq.secret-shield"));
      }
    }
  });

  if (ext === "py") {
    const hasClose = content.includes(".close()");
    lines.forEach((line, idx) => {
      const tr = line.trim();
      if (tr.startsWith("#")) return;
      if (/f["'](?:SELECT|INSERT|UPDATE|DELETE)\b.*\{.*\}["']/i.test(line)) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Error, "Potential SQL injection via formatted query string", "veriq.py-sqli"));
      }
      if (/^\s*except\s*:\s*(?:#.*)?$/.test(line)) {
        const indent = line.match(/^\s*/)?.[0] || "";
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Warning, "Use specific exception type instead of bare except", "veriq.py-except", `${indent}except Exception as err:`));
      }
      if (/=\s*sqlite3\.connect\(/.test(line) && !hasClose) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Warning, "Database connection opened without closing or context manager", "veriq.py-conn"));
      }
      if (/=\s*open\(/.test(line) && !/^\s*with\s+/.test(line)) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Information, "Prefer 'with open(...)' context manager", "veriq.py-open"));
      }
      if (/def\s+\w+\([^)]*=\s*(\[\]|\{\})/.test(line)) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Warning, "Avoid mutable default arguments in function signature", "veriq.py-mutable"));
      }
      if (/^\s*print\(/.test(line)) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Information, "Replace print() with structured logging", "veriq.py-print", line.replace("print(", "logger.info(")));
      }
    });
  }

  if (["js", "jsx", "ts", "tsx"].includes(ext)) {
    lines.forEach((line, idx) => {
      const tr = line.trim();
      if (tr.startsWith("//") || tr.startsWith("/*")) return;
      if (/\bvar\s+\w+/.test(line)) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Information, "Prefer 'const' or 'let' instead of 'var'", "veriq.ts-var", line.replace(/\bvar\b/, "const")));
      }
      if (/[^=!]==[^=]/.test(line) || /[^!]!=[^=]/.test(line)) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Information, "Use strict equality (=== / !==)", "veriq.ts-eq", line.replace(/([^=!])==([^=])/g, "$1===$2").replace(/([^!])!=([^=])/g, "$1!==$2")));
      }
      if (/\.innerHTML\s*=/.test(line) || /\beval\s*\(/.test(line)) {
        const fix = line.includes("innerHTML") ? line.replace(/\.innerHTML\s*=/, ".textContent =") : undefined;
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Warning, "Avoid unsafe DOM injection or eval()", "veriq.ts-xss", fix));
      }
      if (/catch\s*\([^)]*\)\s*\{\s*\}/.test(line)) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Warning, "Empty catch block swallows errors silently", "veriq.ts-emptycatch"));
      }
    });
  }

  if (["c", "cpp", "cc", "cxx", "h", "hpp"].includes(ext)) {
    const lower = content.toLowerCase();
    const mallocCount = (lower.match(/\b(?:malloc|calloc|realloc)\s*\(/g) || []).length;
    const freeCount = (lower.match(/\bfree\s*\(/g) || []).length;
    if (mallocCount > freeCount) {
      diags.push(makeDiag(0, lines[0] || "", vscode.DiagnosticSeverity.Warning, `Allocation / Deallocation Asymmetry (${mallocCount} allocs vs ${freeCount} free). Prefer RAII containers.`, "veriq.cpp-asymmetry"));
    } else if (mallocCount > 0) {
      let allocLine = -1;
      let braceDepth = 0;
      let allocDepth = 0;
      let sawFree = false;
      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i];
        const tr = ln.trim();
        if (tr.startsWith("//")) continue;
        if (allocLine === -1 && /\b(?:malloc|calloc|realloc)\s*\(/.test(ln)) {
          allocLine = i;
          allocDepth = braceDepth;
          sawFree = false;
        }
        if (allocLine !== -1 && /\bfree\s*\(/.test(ln)) sawFree = true;
        if (allocLine !== -1 && !sawFree && i > allocLine && /\breturn\s+(?:nullptr|NULL|-1|false|0)\s*;/.test(tr)) {
          diags.push(makeDiag(i, ln, vscode.DiagnosticSeverity.Warning, `Heap allocation from line ${allocLine + 1} leaked on early return path`, "veriq.cpp-leak"));
          allocLine = -1;
        }
        for (const ch of ln) {
          if (ch === "{") braceDepth++;
          else if (ch === "}") {
            braceDepth = Math.max(0, braceDepth - 1);
            if (allocLine !== -1 && braceDepth < allocDepth) allocLine = -1;
          }
        }
      }
    }

    lines.forEach((line, idx) => {
      if (/\b(strcpy|strcat|sprintf|gets)\s*\(/.test(line)) {
        diags.push(makeDiag(idx, line, vscode.DiagnosticSeverity.Warning, "Unsafe unbounded C string function (use strncpy/snprintf/std::string)", "veriq.cpp-unsafe-cstr"));
      }
    });
  }

  return diags;
}

class VeriqCodeActionProvider {
  provideCodeActions(document, _range, context) {
    const actions = [];
    for (const diag of context.diagnostics) {
      if (diag.source !== "Veriq") continue;
      if (typeof diag._veriqFix === "string") {
        const action = new vscode.CodeAction("Veriq: Apply deterministic fix ($0 tokens)", vscode.CodeActionKind.QuickFix);
        action.edit = new vscode.WorkspaceEdit();
        const lineRange = document.lineAt(diag.range.start.line).range;
        action.edit.replace(document.uri, lineRange, diag._veriqFix);
        action.diagnostics = [diag];
        action.isPreferred = true;
        actions.push(action);
      }
      const aiFix = new vscode.CodeAction("Veriq: Ask AI to Fix Finding", vscode.CodeActionKind.QuickFix);
      aiFix.command = {
        command: "veriq.aiFixLine",
        title: "Ask Veriq AI to Fix",
        arguments: [document.uri, diag.range.start.line + 1, diag.message],
      };
      aiFix.diagnostics = [diag];
      actions.push(aiFix);
    }
    return actions;
  }
}

function renderSidebarHtml(findingsSummary) {
  const rows = findingsSummary.slice(0, 60).map((f) =>
    `<div class="item" onclick="openLoc('${encodeURIComponent(f.file)}', ${f.line})">
      <div class="title">${f.severity.toUpperCase()} · ${f.message.replace(/</g, "&lt;")}</div>
      <div class="loc">${path.basename(f.file)}:${f.line}</div>
    </div>`
  ).join("");

  return `<!DOCTYPE html><html><head><style>
    body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:10px;font-size:12px}
    button{width:100%;padding:6px 8px;margin-bottom:6px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:none;border-radius:3px;cursor:pointer;text-align:left}
    button.sec{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
    .item{padding:6px;border-bottom:1px solid var(--vscode-panel-border);cursor:pointer}
    .item:hover{background:var(--vscode-list-hoverBackground)}
    .title{font-weight:600;margin-bottom:2px}
    .loc{opacity:0.75;font-family:monospace;font-size:11px}
  </style></head><body>
    <button onclick="cmd('scanWorkspace')">Scan Workspace ($0 Tokens)</button>
    <button class="sec" onclick="cmd('aiReviewWorkspace')">Run AI Review (Gemini / Local)</button>
    <button class="sec" onclick="cmd('openWorkbench')">Open Full Veriq Workbench</button>
    <div style="margin:8px 0 4px;opacity:0.8;font-weight:600">Findings (${findingsSummary.length})</div>
    ${rows || '<div style="opacity:0.7">No findings detected.</div>'}
    <script>
      const vscode = acquireVsCodeApi();
      function cmd(name){ vscode.postMessage({ type: 'cmd', name }); }
      function openLoc(file, line){ vscode.postMessage({ type: 'open', file: decodeURIComponent(file), line }); }
    </script>
  </body></html>`;
}

function activate(context) {
  const collection = vscode.languages.createDiagnosticCollection("veriq");
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = "veriq.scanWorkspace";
  statusBar.text = "$(shield) Veriq: Ready";
  statusBar.tooltip = "Run offline Veriq workspace scan ($0 tokens)";
  statusBar.show();

  const collectSummary = () => {
    const items = [];
    collection.forEach((uri, diags) => {
      for (const d of diags) {
        items.push({
          file: uri.fsPath,
          line: d.range.start.line + 1,
          severity: d.severity === vscode.DiagnosticSeverity.Error ? "critical" : d.severity === vscode.DiagnosticSeverity.Warning ? "high" : "info",
          message: d.message,
        });
      }
    });
    return items;
  };

  const updateUi = () => {
    const items = collectSummary();
    statusBar.text = items.length > 0 ? `$(shield) Veriq: ${items.length} finding${items.length === 1 ? "" : "s"}` : "$(shield) Veriq: Clean";
    if (sidebarViewRef) {
      sidebarViewRef.webview.html = renderSidebarHtml(items);
    }
  };

  const scanDocument = (doc) => {
    if (!doc || doc.uri.scheme !== "file") return;
    const ext = path.extname(doc.fileName).replace(/^\./, "").toLowerCase();
    if (!SUPPORTED_EXTS.has(ext)) return;
    const diags = scanText(doc.fileName, doc.getText());
    collection.set(doc.uri, diags);
    updateUi();
  };

  const scanWorkspace = async () => {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      updateUi();
      return;
    }
    collection.clear();
    let filesCount = 0;
    const walk = (dir) => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.name.startsWith(".") || IGNORED_DIRS.has(e.name)) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.isFile()) {
          const ext = path.extname(e.name).replace(/^\./, "").toLowerCase();
          if (!SUPPORTED_EXTS.has(ext)) continue;
          try {
            if (fs.statSync(full).size > 512 * 1024) continue;
            const content = fs.readFileSync(full, "utf-8");
            const diags = scanText(full, content);
            if (diags.length > 0) collection.set(vscode.Uri.file(full), diags);
            filesCount++;
          } catch {}
        }
      }
    };
    for (const f of folders) walk(f.uri.fsPath);
    updateUi();
    vscode.window.setStatusBarMessage(`Veriq scanned ${filesCount} files offline ($0 tokens).`, 4000);
  };

  const openWorkbench = async () => {
    try {
      const baseUrl = await ensureVeriqServer(context);
      if (!baseUrl) {
        vscode.window.showErrorMessage("Bundled Veriq server not found. Configure veriq.serverUrl or build Veriq first.");
        return;
      }
      const panel = vscode.window.createWebviewPanel("veriqWorkbench", "Veriq Workbench", vscode.ViewColumn.Beside, {
        enableScripts: true,
        retainContextWhenHidden: true,
      });
      panel.webview.html = `<!DOCTYPE html><html><body style="margin:0;padding:0;overflow:hidden;background:#131519">
        <iframe src="${baseUrl}" style="width:100vw;height:100vh;border:none"></iframe>
      </body></html>`;
    } catch (err) {
      vscode.window.showErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const aiReviewWorkspace = async () => {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) return;
    try {
      const baseUrl = await ensureVeriqServer(context);
      if (!baseUrl) throw new Error("Veriq server unavailable.");
      const targetPath = folders[0].uri.fsPath;
      const report = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "Veriq AI Review running..." },
        () => httpRequestJson(`${baseUrl}/api/review`, "POST", { path: targetPath, modelId: "gemini-4-hydrogen" })
      );
      collection.clear();
      const byFile = new Map();
      for (const f of report.findings || []) {
        const abs = path.resolve(targetPath, f.file);
        if (!byFile.has(abs)) byFile.set(abs, []);
        const sev = f.severity === "critical" ? vscode.DiagnosticSeverity.Error : f.severity === "high" || f.severity === "medium" ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
        const ln = Math.max(0, (Number(f.line_start) || 1) - 1);
        const d = new vscode.Diagnostic(new vscode.Range(ln, 0, ln, 120), `${f.title}: ${f.explanation}`, sev);
        d.source = "Veriq AI";
        byFile.get(abs).push(d);
      }
      for (const [abs, diags] of byFile.entries()) {
        collection.set(vscode.Uri.file(abs), diags);
      }
      updateUi();
    } catch (err) {
      vscode.window.showWarningMessage(`AI review fallback (${err instanceof Error ? err.message : String(err)}). Running offline scan.`);
      await scanWorkspace();
    }
  };

  const aiFixLine = async (uriArg, lineArg, msgArg) => {
    const editor = vscode.window.activeTextEditor;
    const doc = uriArg ? await vscode.workspace.openTextDocument(uriArg) : editor?.document;
    if (!doc) return;
    const line = lineArg || (editor ? editor.selection.active.line + 1 : 1);
    try {
      const baseUrl = await ensureVeriqServer(context);
      if (!baseUrl) throw new Error("Veriq server unavailable.");
      const res = await httpRequestJson(`${baseUrl}/api/review/fix`, "POST", {
        file: path.basename(doc.fileName),
        content: doc.getText(),
        lineStart: line,
        lineEnd: line,
        modelId: "gemini-4-hydrogen",
        finding: { title: msgArg || "Code issue", explanation: msgArg || "" },
      });
      if (typeof res.updatedContent === "string") {
        const edit = new vscode.WorkspaceEdit();
        const fullRange = new vscode.Range(0, 0, doc.lineCount, 0);
        edit.replace(doc.uri, fullRange, res.updatedContent);
        await vscode.workspace.applyEdit(edit);
        vscode.window.showInformationMessage(`Veriq AI applied fix: ${res.explanation || "Updated"}`);
      }
    } catch (err) {
      vscode.window.showErrorMessage(`Veriq AI Fix failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  context.subscriptions.push(
    collection,
    statusBar,
    vscode.window.registerWebviewViewProvider("veriq.sidebarView", {
      resolveWebviewView(webviewView) {
        sidebarViewRef = webviewView;
        webviewView.webview.options = { enableScripts: true };
        webviewView.webview.onDidReceiveMessage(async (msg) => {
          if (msg.type === "cmd") {
            if (msg.name === "scanWorkspace") await scanWorkspace();
            else if (msg.name === "aiReviewWorkspace") await aiReviewWorkspace();
            else if (msg.name === "openWorkbench") await openWorkbench();
          } else if (msg.type === "open" && msg.file) {
            const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(msg.file));
            const ed = await vscode.window.showTextDocument(doc);
            const pos = new vscode.Position(Math.max(0, (msg.line || 1) - 1), 0);
            ed.selection = new vscode.Selection(pos, pos);
            ed.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
          }
        });
        updateUi();
      },
    }),
    vscode.languages.registerCodeActionsProvider({ scheme: "file" }, new VeriqCodeActionProvider(), {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
    }),
    vscode.commands.registerCommand("veriq.scanWorkspace", scanWorkspace),
    vscode.commands.registerCommand("veriq.scanActiveFile", () => {
      if (vscode.window.activeTextEditor) scanDocument(vscode.window.activeTextEditor.document);
    }),
    vscode.commands.registerCommand("veriq.aiReviewWorkspace", aiReviewWorkspace),
    vscode.commands.registerCommand("veriq.aiFixLine", aiFixLine),
    vscode.commands.registerCommand("veriq.openWorkbench", openWorkbench),
    vscode.commands.registerCommand("veriq.clearDiagnostics", () => {
      collection.clear();
      updateUi();
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (vscode.workspace.getConfiguration("veriq").get("scanOnSave", true)) {
        scanDocument(doc);
      }
    }),
    vscode.workspace.onDidOpenTextDocument(scanDocument)
  );

  if (vscode.window.activeTextEditor) {
    scanDocument(vscode.window.activeTextEditor.document);
  }
  void scanWorkspace();
}

function deactivate() {
  if (bundledServerProc && !bundledServerProc.killed) {
    bundledServerProc.kill("SIGTERM");
  }
}

module.exports = { activate, deactivate };
