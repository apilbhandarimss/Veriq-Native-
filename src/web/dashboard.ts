import { ReviewReport } from "../core/schemas.js";
import { ModelProfileView } from "../core/modelRegistry.js";
import { VeriqExtension } from "../core/extensions.js";
import { WorkspaceSettings } from "../core/settings.js";

export interface InitialSessionContext {
  activeRoot: string;
  displayName: string;
  openTabs: string[];
  activeFile: string | null;
  selectedModelId: string;
  recentRoots: string[];
}

export function renderHtmlDashboard(
  reportData: ReviewReport,
  initialModels: ModelProfileView[],
  initialExtensions: VeriqExtension[],
  initialEnvStatus: Array<{ name: string; configured: boolean }>,
  initialSettings?: WorkspaceSettings,
  initialSession?: InitialSessionContext
): string {
  const safeJson = (val: unknown) => JSON.stringify(val).replace(/</g, "\\u003c");
  const escapeSsrText = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const resolvedSession: InitialSessionContext = initialSession || {
    activeRoot: "demo_repo",
    displayName: "demo_repo",
    openTabs: [],
    activeFile: null,
    selectedModelId: "mock-default",
    recentRoots: ["demo_repo"],
  };
  const initialReportJson = safeJson(reportData);
  const initialModelsJson = safeJson(initialModels);
  const initialExtensionsJson = safeJson(initialExtensions);
  const initialEnvJson = safeJson(initialEnvStatus);
  const initialSessionJson = safeJson(resolvedSession);
  const initialServerSettingsJson = safeJson(
    initialSettings || {
      toolchain: {
        cppCompiler: "g++",
        cCompiler: "gcc",
        cmakeBin: "cmake",
        pythonBin: "python3",
        nodeBin: "node",
        defaultCppStd: "c++17",
        extraPaths: [],
      },
    }
  );
  const ssrDisplayRoot = escapeSsrText(resolvedSession.displayName || resolvedSession.activeRoot || "demo_repo");

  return `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Veriq — Code Editor & Review</title>
  <meta name="description" content="Code Quality, Memory Leak, and Security Review IDE">
  <meta name="theme-color" content="#131519">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="Veriq">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" type="image/svg+xml" href="/icon.svg">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/veriq.css">
  <link rel="stylesheet" href="/monaco/vs/editor/editor.main.css">
  <style>
    :root {
      --bg-canvas: #ffffff;
      --bg-panel: #f8f9fb;
      --bg-elevated: #ffffff;
      --bg-hover: #eef1f5;
      --bg-active: #e4e8ef;
      --border-hairline: #e2e5ec;
      --text-primary: #18181b;
      --text-secondary: #52525b;
      --text-muted: #71717a;
      --btn-primary-bg: #18181b;
      --btn-primary-hover: #27272a;
      --btn-primary-text: #ffffff;
      --accent-line: #18181b;
      --sev-critical: #b91c1c;
      --sev-high: #c2410c;
      --sev-medium: #a16207;
      --sev-ok: #15803d;
    }
    html.dark {
      --bg-canvas: #131519;
      --bg-panel: #181a20;
      --bg-elevated: #1f222a;
      --bg-hover: #262a34;
      --bg-active: #2e3340;
      --border-hairline: #272b35;
      --text-primary: #e8eaef;
      --text-secondary: #9da4b4;
      --text-muted: #6c7385;
      --btn-primary-bg: #e8eaef;
      --btn-primary-hover: #ffffff;
      --btn-primary-text: #131519;
      --accent-line: #d4d8e2;
      --sev-critical: #f87171;
      --sev-high: #fb923c;
      --sev-medium: #fbbf24;
      --sev-ok: #4ade80;
    }
    * { box-sizing: border-box; }
    html, body {
      height: 100%;
      margin: 0;
      padding: 0;
      background-color: var(--bg-canvas);
      color: var(--text-primary);
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    code, pre, .font-mono {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }
    .tabular-nums { font-variant-numeric: tabular-nums; }
    .bg-canvas { background-color: var(--bg-canvas); }
    .bg-panel { background-color: var(--bg-panel); }
    .bg-elevated { background-color: var(--bg-elevated); }
    .bg-active-item { background-color: var(--bg-active); }
    .hover-item:hover { background-color: var(--bg-hover); }
    .border-hairline { border-color: var(--border-hairline); }
    .divide-y.border-hairline > :not([hidden]) ~ :not([hidden]) { border-color: var(--border-hairline) !important; }
    .text-main { color: var(--text-primary); }
    .text-sub { color: var(--text-secondary); }
    .text-muted-ink { color: var(--text-muted); }
    .text-error { color: var(--sev-critical); }
    .hover-error:hover { color: var(--sev-critical); }
    .btn-primary {
      background-color: var(--btn-primary-bg);
      color: var(--btn-primary-text);
      transition: background-color 0.12s ease, opacity 0.12s ease;
    }
    .btn-primary:hover { background-color: var(--btn-primary-hover); }
    .btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-secondary {
      background-color: var(--bg-elevated);
      color: var(--text-primary);
      border: 1px solid var(--border-hairline);
      transition: background-color 0.12s ease;
    }
    .btn-secondary:hover { background-color: var(--bg-hover); }
    .input-field {
      background-color: var(--bg-canvas);
      color: var(--text-primary);
      border: 1px solid var(--border-hairline);
      outline: none;
    }
    .input-field:focus { border-color: var(--text-secondary); }
    .resizer-v {
      width: 4px;
      cursor: col-resize;
      background: var(--border-hairline);
      transition: background-color 0.12s ease;
      flex-shrink: 0;
    }
    .resizer-v:hover, .resizer-v.dragging { background: var(--text-secondary); }
    .resizer-h {
      height: 4px;
      cursor: row-resize;
      background: var(--border-hairline);
      transition: background-color 0.12s ease;
      flex-shrink: 0;
    }
    .resizer-h:hover, .resizer-h.dragging { background: var(--text-secondary); }
    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: var(--border-hairline); border-radius: 4px; }
    ::-webkit-scrollbar-thumb:hover { background: var(--text-muted); }
    @media (prefers-reduced-motion: reduce) {
      * { transition-duration: 0.01ms !important; }
    }
  </style>
</head>
<body class="h-screen flex flex-col overflow-hidden select-none">

  <!-- Top Workbench & VS Code Menu Bar -->
  <header class="h-11 shrink-0 border-b border-hairline bg-panel px-2.5 flex items-center justify-between gap-2 relative z-30 flex-nowrap">
    <div class="flex items-center gap-1.5 min-w-0 flex-nowrap">
      <div class="flex items-center gap-1.5 shrink-0" title="Veriq IDE">
        <svg width="22" height="22" viewBox="0 0 512 512" aria-hidden="true" class="shrink-0 rounded">
          <rect width="512" height="512" rx="96" fill="#131519"/>
          <rect x="44" y="44" width="424" height="424" rx="72" fill="#1f222a" stroke="#2e3340" stroke-width="10"/>
          <path d="M137 188 L192 315 L248 188" fill="none" stroke="#e8eaef" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="311" cy="269" r="46" fill="none" stroke="#e8eaef" stroke-width="38"/>
          <line x1="357" y1="226" x2="357" y2="366" stroke="#e8eaef" stroke-width="38" stroke-linecap="round"/>
          <circle cx="379" cy="180" r="20" fill="#4ade80"/>
        </svg>
        <span class="hidden sm:inline text-sm font-semibold tracking-tight text-main whitespace-nowrap">Veriq</span>
      </div>

      <!-- VS Code Menu Bar -->
      <div id="vscode-menubar" class="flex items-center gap-0.5 text-xs text-sub relative shrink-0 flex-nowrap">
        <div class="relative vmenu-wrap">
          <button type="button" onclick="toggleTopMenu('file', event)" class="px-1.5 py-1 rounded hover-item hover:text-main transition-colors whitespace-nowrap">File</button>
          <div id="vmenu-file" class="hidden vmenu-pop absolute left-0 top-full mt-1 w-56 bg-elevated border border-hairline rounded shadow-xl py-1 z-50 text-xs">
            <button onclick="closeAllTopMenus(); promptInlineCreate('file')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>New File...</span><span class="text-[10px] font-mono text-sub">Ctrl+N</span></button>
            <button onclick="closeAllTopMenus(); promptInlineCreate('folder')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>New Folder...</span></button>
            <button onclick="closeAllTopMenus(); openFolderModal('open')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Open Folder / Project...</span><span class="text-[10px] font-mono text-sub">Ctrl+O</span></button>
            <button onclick="closeAllTopMenus(); openFolderModal('scaffold')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>New Project Template...</span></button>
            <div class="my-1 border-t border-hairline"></div>
            <button onclick="closeAllTopMenus(); saveActiveFile()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Save</span><span class="text-[10px] font-mono text-sub">Ctrl+S</span></button>
            <button onclick="closeAllTopMenus(); if (state.activeFile) closeTab(state.activeFile)" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Close Active Tab</span><span class="text-[10px] font-mono text-sub">Ctrl+W</span></button>
            <div class="my-1 border-t border-hairline"></div>
            <button onclick="closeAllTopMenus(); openSettingsModal('general')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Settings...</span><span class="text-[10px] font-mono text-sub">Ctrl+,</span></button>
          </div>
        </div>
        <div class="relative vmenu-wrap">
          <button type="button" onclick="toggleTopMenu('edit', event)" class="px-1.5 py-1 rounded hover-item hover:text-main transition-colors whitespace-nowrap">Edit</button>
          <div id="vmenu-edit" class="hidden vmenu-pop absolute left-0 top-full mt-1 w-56 bg-elevated border border-hairline rounded shadow-xl py-1 z-50 text-xs">
            <button onclick="closeAllTopMenus(); runEditorCommand('undo')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Undo</span><span class="text-[10px] font-mono text-sub">Ctrl+Z</span></button>
            <button onclick="closeAllTopMenus(); runEditorCommand('redo')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Redo</span><span class="text-[10px] font-mono text-sub">Ctrl+Y</span></button>
            <div class="my-1 border-t border-hairline"></div>
            <button onclick="closeAllTopMenus(); runEditorCommand('actions.find')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Find</span><span class="text-[10px] font-mono text-sub">Ctrl+F</span></button>
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.startFindReplaceAction')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Replace</span><span class="text-[10px] font-mono text-sub">Ctrl+H</span></button>
            <button onclick="closeAllTopMenus(); setSidebarView('search')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Find in Files</span></button>
            <div class="my-1 border-t border-hairline"></div>
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.commentLine')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Toggle Line Comment</span><span class="text-[10px] font-mono text-sub">Ctrl+/</span></button>
            <button onclick="closeAllTopMenus(); formatActiveFile()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Format Document</span></button>
          </div>
        </div>
        <div class="relative vmenu-wrap">
          <button type="button" onclick="toggleTopMenu('selection', event)" class="px-1.5 py-1 rounded hover-item hover:text-main transition-colors whitespace-nowrap">Selection</button>
          <div id="vmenu-selection" class="hidden vmenu-pop absolute left-0 top-full mt-1 w-56 bg-elevated border border-hairline rounded shadow-xl py-1 z-50 text-xs">
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.selectAll')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Select All</span><span class="text-[10px] font-mono text-sub">Ctrl+A</span></button>
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.smartSelect.expand')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Expand Selection</span></button>
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.copyLinesDownAction')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Duplicate Line Down</span></button>
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.moveLinesUpAction')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Move Line Up</span><span class="text-[10px] font-mono text-sub">Alt+Up</span></button>
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.moveLinesDownAction')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Move Line Down</span><span class="text-[10px] font-mono text-sub">Alt+Down</span></button>
          </div>
        </div>
        <div class="relative vmenu-wrap">
          <button type="button" onclick="toggleTopMenu('view', event)" class="px-1.5 py-1 rounded hover-item hover:text-main transition-colors whitespace-nowrap">View</button>
          <div id="vmenu-view" class="hidden vmenu-pop absolute left-0 top-full mt-1 w-60 bg-elevated border border-hairline rounded shadow-xl py-1 z-50 text-xs">
            <button onclick="closeAllTopMenus(); openPalette(true)" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Command Palette...</span><span class="text-[10px] font-mono text-sub">Ctrl+Shift+P</span></button>
            <div class="my-1 border-t border-hairline"></div>
            <button onclick="closeAllTopMenus(); toggleSidebarPanel()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Toggle Left Sidebar</span><span class="text-[10px] font-mono text-sub">Ctrl+B</span></button>
            <button onclick="closeAllTopMenus(); toggleProblemsPanel()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Toggle Review / Problems</span><span class="text-[10px] font-mono text-sub">Ctrl+Shift+M</span></button>
            <button onclick="closeAllTopMenus(); executeShortcutAction('toggleTerminal')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Toggle Terminal Drawer</span><span class="text-[10px] font-mono text-sub">Ctrl+\`</span></button>
            <div class="my-1 border-t border-hairline"></div>
            <button onclick="closeAllTopMenus(); setSidebarView('explorer')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Explorer</span></button>
            <button onclick="closeAllTopMenus(); setSidebarView('git')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Source Control (Git)</span><span class="text-[10px] font-mono text-sub">Ctrl+Shift+G</span></button>
            <button onclick="closeAllTopMenus(); setSidebarView('extensions')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Extensions</span></button>
            <div class="my-1 border-t border-hairline"></div>
            <button onclick="closeAllTopMenus(); toggleWordWrapShortcut()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Toggle Word Wrap</span><span class="text-[10px] font-mono text-sub">Alt+Z</span></button>
            <button onclick="closeAllTopMenus(); setUiTheme(state.prefs.theme === 'dark' ? 'light' : 'dark')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Toggle Light / Dark Theme</span></button>
          </div>
        </div>
        <div class="relative vmenu-wrap">
          <button type="button" onclick="toggleTopMenu('go', event)" class="px-1.5 py-1 rounded hover-item hover:text-main transition-colors whitespace-nowrap">Go</button>
          <div id="vmenu-go" class="hidden vmenu-pop absolute left-0 top-full mt-1 w-56 bg-elevated border border-hairline rounded shadow-xl py-1 z-50 text-xs">
            <button onclick="closeAllTopMenus(); openPalette(false)" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Quick Open File...</span><span class="text-[10px] font-mono text-sub">Ctrl+P</span></button>
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.gotoLine')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Go to Line...</span><span class="text-[10px] font-mono text-sub">Ctrl+G</span></button>
            <button onclick="closeAllTopMenus(); runEditorCommand('editor.action.quickOutline')" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Go to Symbol in Editor</span><span class="text-[10px] font-mono text-sub">Ctrl+Shift+O</span></button>
          </div>
        </div>
        <div class="relative vmenu-wrap">
          <button type="button" onclick="toggleTopMenu('run', event)" class="px-1.5 py-1 rounded hover-item hover:text-main transition-colors whitespace-nowrap">Run</button>
          <div id="vmenu-run" class="hidden vmenu-pop absolute left-0 top-full mt-1 w-56 bg-elevated border border-hairline rounded shadow-xl py-1 z-50 text-xs">
            <button onclick="closeAllTopMenus(); runActiveTarget()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Run Active Target</span><span class="text-[10px] font-mono text-sub">F5</span></button>
            <button onclick="closeAllTopMenus(); buildActiveTarget()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Build Target (CMake)</span><span class="text-[10px] font-mono text-sub">Ctrl+Shift+B</span></button>
            <div class="my-1 border-t border-hairline"></div>
            <button onclick="closeAllTopMenus(); runWorkspaceReview()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Run AI / Code Review</span><span class="text-[10px] font-mono text-sub">Ctrl+Shift+R</span></button>
            <button onclick="closeAllTopMenus(); runLiveReviewNow()" class="w-full px-3 py-1.5 text-left flex justify-between items-center hover-item text-main"><span>Evaluate Current File</span></button>
          </div>
        </div>
      </div>

      <span class="text-muted-ink shrink-0 hidden 2xl:inline" aria-hidden="true">/</span>
      <button onclick="openFolderModal()" id="breadcrumb-folder" class="hidden 2xl:inline text-xs font-mono text-sub hover:text-main transition-colors truncate whitespace-nowrap" title="Open project or disk folder">
        ${ssrDisplayRoot}
      </button>
      <span id="breadcrumb-sep" class="text-muted-ink shrink-0 hidden" aria-hidden="true">/</span>
      <span id="breadcrumb-file" class="text-xs font-mono text-main truncate hidden"></span>
    </div>

    <div class="flex items-center gap-1.5 shrink-0 flex-nowrap">
      <div class="hidden xl:flex items-center gap-1 border border-hairline rounded bg-elevated px-1.5 py-0.5">
        <select id="header-target-select" aria-label="Build Target" class="max-w-[120px] bg-transparent text-xs font-mono text-main outline-none py-1 pr-1"></select>
        <button onclick="buildActiveTarget()" title="Build Target (Ctrl+Shift+B)" class="px-2 py-1 text-xs font-medium text-sub hover:text-main hover-item rounded whitespace-nowrap">Build</button>
        <button onclick="runActiveTarget()" title="Run Target (F5)" class="px-2 py-1 text-xs font-medium text-main hover-item rounded whitespace-nowrap">Run</button>
      </div>
      <button onclick="openFolderModal()" class="btn-secondary px-2 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0">
        Project
      </button>
      <button onclick="makeProjectDescription()" id="make-desc-btn" class="hidden lg:inline-flex btn-secondary px-2 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0" title="Generate PROJECT_DESCRIPTION.md explaining how the reviewed project works, its architecture, and flaws">
        Description
      </button>
      <select id="model-select" aria-label="Active Agent" class="input-field max-w-[115px] md:max-w-[155px] px-2 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0"></select>
      <button onclick="runWorkspaceReview()" id="run-review-btn" class="btn-primary px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0" title="Run Review (Ctrl+Shift+R)">
        Review
      </button>
      <button onclick="triggerPwaInstall()" id="pwa-install-btn" class="hidden md:inline-flex btn-secondary px-2 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0" title="Install Veriq as a standalone desktop or web app">
        Install App
      </button>
    </div>
  </header>
  <div id="offline-banner" class="hidden shrink-0 px-4 py-1 text-[11px] bg-panel border-b border-hairline flex items-center justify-between" style="color: var(--sev-medium)">
    <span>Offline mode — cached workspace UI is ready; cloud AI calls require internet or local Ollama.</span>
  </div>

  <!-- Main IDE Workbench -->
  <div class="flex-1 flex min-h-0 overflow-hidden" id="workbench-root">

    <!-- Far-Left Activity Bar -->
    <nav class="w-11 shrink-0 border-r border-hairline bg-panel flex flex-col items-center justify-between py-2" aria-label="Activity Bar">
      <div class="flex flex-col items-center gap-1">
        <button onclick="setSidebarView('explorer')" id="act-explorer" title="Explorer (Ctrl+B)" class="w-8 h-8 flex items-center justify-center rounded text-main bg-active-item transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
        </button>
        <button onclick="setSidebarView('search')" id="act-search" title="Search Files" class="w-8 h-8 flex items-center justify-center rounded text-sub hover-item transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        </button>
        <button onclick="setSidebarView('git')" id="act-git" title="Source Control / Git (Ctrl+Shift+G)" class="relative w-8 h-8 flex items-center justify-center rounded text-sub hover-item transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" y1="9" x2="6" y2="21"/></svg>
          <span id="git-badge" class="hidden absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-mono font-semibold flex items-center justify-center bg-[#4ade80] text-[#131519]">0</span>
        </button>
        <button onclick="setSidebarView('build')" id="act-build" title="CMake, Build & Run Targets" class="w-8 h-8 flex items-center justify-center rounded text-sub hover-item transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        </button>
        <button onclick="setSidebarView('agents')" id="act-agents" title="Agents & Custom Instructions" class="w-8 h-8 flex items-center justify-center rounded text-sub hover-item transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>
        </button>
        <button onclick="setSidebarView('extensions')" id="act-extensions" title="Extensions & Open VSX" class="w-8 h-8 flex items-center justify-center rounded text-sub hover-item transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
        </button>
      </div>
      <div class="flex flex-col items-center gap-1">
        <button onclick="openSettingsModal('general')" id="act-settings" title="Settings (Ctrl+,)" class="w-8 h-8 flex items-center justify-center rounded text-sub hover-item transition-colors">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
      </div>
    </nav>

    <!-- Primary Left Sidebar (Resizable) -->
    <aside id="left-sidebar" style="width: 268px;" class="shrink-0 bg-panel flex flex-col min-h-0">

      <!-- View 1: Explorer -->
      <div id="sidebar-explorer" class="flex-1 flex flex-col min-h-0">
        <div class="h-9 px-3 border-b border-hairline flex items-center justify-between gap-2 shrink-0">
          <span id="explorer-title" class="text-xs font-semibold text-sub truncate">Explorer</span>
          <div class="flex items-center gap-0.5 shrink-0">
            <button onclick="openOrCreateInstructionsMd()" title="Open workspace instructions.md" class="px-1.5 py-0.5 text-[11px] font-mono text-sub hover:text-main hover-item rounded">
              inst.md
            </button>
            <button onclick="promptInlineCreate('file')" title="New File" aria-label="New File" class="p-1 text-sub hover:text-main hover-item rounded transition-colors">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>
            </button>
            <button onclick="promptInlineCreate('folder')" title="New Folder" aria-label="New Folder" class="p-1 text-sub hover:text-main hover-item rounded transition-colors">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>
            </button>
            <button onclick="refreshTree()" title="Refresh Explorer" aria-label="Refresh Explorer" class="p-1 text-sub hover:text-main hover-item rounded transition-colors">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
            <button onclick="toggleSidebarPanel(false)" title="Close Sidebar (Ctrl+B)" aria-label="Close Sidebar" class="px-1.5 py-0.5 text-xs text-sub hover:text-main hover-item rounded">×</button>
          </div>
        </div>

        <div id="inline-create-box" class="hidden px-2.5 py-2 border-b border-hairline bg-canvas">
          <div class="text-[11px] text-sub mb-1" id="inline-create-label">New file path</div>
          <div class="flex items-center gap-1.5">
            <input id="inline-create-input" type="text" placeholder="e.g. src/helper.cpp" class="input-field flex-1 min-w-0 px-2 py-1 text-xs font-mono rounded" />
            <button onclick="cancelInlineCreate()" class="px-2 py-1 text-[11px] text-sub hover:text-main">Esc</button>
          </div>
        </div>

        <div id="file-tree" class="flex-1 overflow-y-auto py-1.5 px-1.5 space-y-0.5 text-[13px]"></div>
      </div>

      <!-- View 2: Search -->
      <div id="sidebar-search" class="hidden flex-1 flex flex-col min-h-0">
        <div class="h-9 px-3 border-b border-hairline flex items-center justify-between shrink-0">
          <span class="text-xs font-semibold text-sub">Search</span>
          <button onclick="toggleSidebarPanel(false)" title="Close Sidebar (Ctrl+B)" class="px-1.5 py-0.5 text-xs text-sub hover:text-main hover-item rounded">×</button>
        </div>
        <div class="p-2.5 border-b border-hairline">
          <input id="search-input" type="text" placeholder="Search across files..." class="input-field w-full px-2.5 py-1.5 text-xs font-mono rounded" />
        </div>
        <div id="search-results" class="flex-1 overflow-y-auto divide-y border-hairline text-xs">
          <div class="p-3 text-muted-ink">Type to search inside the active folder.</div>
        </div>
      </div>

      <!-- View 2b: Source Control (Git) -->
      <div id="sidebar-git" class="hidden flex-1 flex flex-col min-h-0">
        <div class="h-9 px-3 border-b border-hairline flex items-center justify-between gap-1 shrink-0">
          <span class="text-xs font-semibold text-sub truncate">Source Control</span>
          <div class="flex items-center gap-0.5 shrink-0">
            <button onclick="refreshGitStatus()" title="Refresh Git Status" class="p-1 text-sub hover:text-main hover-item rounded">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
            <button onclick="gitAction('/api/git/pull')" title="Git Pull" class="px-1.5 py-0.5 text-[11px] font-mono text-sub hover:text-main hover-item rounded">↓</button>
            <button onclick="gitAction('/api/git/push')" title="Git Push" class="px-1.5 py-0.5 text-[11px] font-mono text-sub hover:text-main hover-item rounded">↑</button>
            <button onclick="toggleSidebarPanel(false)" title="Close Sidebar (Ctrl+B)" class="px-1.5 py-0.5 text-xs text-sub hover:text-main hover-item rounded">×</button>
          </div>
        </div>
        <div id="git-not-repo" class="hidden p-3 space-y-3 text-xs text-sub">
          <div id="git-empty-msg">This folder is not currently tracked as a Git repository.</div>
          <button onclick="gitAction('/api/git/init')" class="btn-primary w-full py-1.5 text-xs font-medium rounded">Initialize Git Repository</button>
        </div>
        <div id="git-repo-body" class="flex-1 flex flex-col min-h-0">
          <div class="px-3 py-2 border-b border-hairline flex items-center justify-between text-[11px]">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="font-mono text-main truncate" id="git-branch-label">main</span>
              <span class="font-mono text-sub shrink-0" id="git-sync-label"></span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button onclick="gitAction('/api/git/stage')" class="text-sub hover:text-main" title="Stage All Changes">Stage All</button>
            </div>
          </div>
          <div class="p-2.5 border-b border-hairline space-y-2">
            <input id="git-commit-msg" type="text" placeholder="Commit message (Ctrl+Enter to commit)" class="input-field w-full px-2.5 py-1.5 text-xs rounded" />
            <button onclick="gitCommitUi()" class="btn-primary w-full py-1.5 text-xs font-medium rounded">Commit Staged</button>
          </div>
          <div id="git-changes-container" class="flex-1 overflow-y-auto divide-y border-hairline text-xs"></div>
        </div>
      </div>

      <!-- View 3: Build, CMake & Executables -->
      <div id="sidebar-build" class="hidden flex-1 flex flex-col min-h-0">
        <div class="h-9 px-3 border-b border-hairline flex items-center justify-between gap-2 shrink-0">
          <span class="text-xs font-semibold text-sub">Build & Executables</span>
          <div class="flex items-center gap-1 shrink-0">
            <button onclick="toggleAddTargetForm()" class="btn-secondary px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap">
              New Target
            </button>
            <button onclick="toggleSidebarPanel(false)" title="Close Sidebar (Ctrl+B)" class="px-1.5 py-0.5 text-xs text-sub hover:text-main hover-item rounded">×</button>
          </div>
        </div>

        <div class="p-2.5 border-b border-hairline space-y-2">
          <div class="flex items-center gap-1.5">
            <button onclick="buildActiveTarget()" class="btn-secondary flex-1 py-1.5 text-xs font-medium rounded">Build (CMake)</button>
            <button onclick="runActiveTarget()" class="btn-primary flex-1 py-1.5 text-xs font-medium rounded">Run Active</button>
          </div>
          <div class="flex items-center justify-between text-[11px] text-sub">
            <button onclick="openSettingsModal('toolchain')" class="hover:text-main underline-offset-2 hover:underline">Compiler & Paths</button>
            <button onclick="openTerminalTab()" class="hover:text-main underline-offset-2 hover:underline">Open Terminal</button>
          </div>
        </div>

        <!-- Add / Edit Target Form -->
        <div id="add-target-form" class="hidden p-3 border-b border-hairline bg-canvas space-y-2 text-xs overflow-y-auto max-h-96">
          <div class="font-medium text-main" id="target-form-title">Create Executable Target</div>
          <input id="t-id" type="hidden" />
          <input id="t-name" type="text" placeholder="Target name (e.g. worker_bin)" class="input-field w-full px-2 py-1.5 text-xs rounded" />
          <select id="t-kind" onchange="onTargetKindChange()" class="input-field w-full px-2 py-1.5 text-xs rounded">
            <option value="cmake">CMake / C++ Executable</option>
            <option value="cpp">Direct C++ (g++)</option>
            <option value="c">Direct C (gcc)</option>
            <option value="python">Python Script / Module</option>
            <option value="node">Node / Web Check</option>
            <option value="custom">Custom Command</option>
          </select>
          <input id="t-sources" type="text" value="src/main.cpp, src/app.cpp" placeholder="Sources (comma-separated)" class="input-field w-full px-2 py-1.5 text-xs font-mono rounded" />
          <input id="t-includes" type="text" value="include" placeholder="Include directories (e.g. include)" class="input-field w-full px-2 py-1.5 text-xs font-mono rounded" />
          <input id="t-flags" type="text" value="-std=c++17, -Wall" placeholder="Compiler flags" class="input-field w-full px-2 py-1.5 text-xs font-mono rounded" />
          <input id="t-args" type="text" placeholder="Runtime args (optional)" class="input-field w-full px-2 py-1.5 text-xs font-mono rounded" />
          <input id="t-cmd" type="text" placeholder="Custom command (for Custom kind)" class="hidden input-field w-full px-2 py-1.5 text-xs font-mono rounded" />
          <div id="add-target-error" class="hidden text-[11px] text-error"></div>
          <div class="flex items-center justify-end gap-2 pt-1">
            <button onclick="toggleAddTargetForm(false)" class="px-2 py-1 text-[11px] text-sub hover:text-main">Cancel</button>
            <button onclick="submitBuildTarget()" class="btn-primary px-2.5 py-1 text-[11px] font-medium rounded">Save Target</button>
          </div>
        </div>

        <div id="targets-list" class="flex-1 overflow-y-auto divide-y border-hairline"></div>
      </div>

      <!-- View 4: Agents & Instructions -->
      <div id="sidebar-agents" class="hidden flex-1 flex flex-col min-h-0">
        <div class="h-9 px-3 border-b border-hairline flex items-center justify-between gap-2 shrink-0">
          <span class="text-xs font-semibold text-sub">APIs & Models</span>
          <div class="flex items-center gap-1 shrink-0">
            <button onclick="openSettingsModal('agents')" class="btn-secondary px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap">
              Setup / Ollama
            </button>
            <button onclick="toggleSidebarPanel(false)" title="Close Sidebar (Ctrl+B)" class="px-1.5 py-0.5 text-xs text-sub hover:text-main hover-item rounded">×</button>
          </div>
        </div>
        <div class="p-2.5 border-b border-hairline flex items-center justify-between text-[11px]">
          <button onclick="openOrCreateInstructionsMd()" class="text-main hover:underline font-mono">workspace instructions.md</button>
          <button onclick="openSettingsModal('agents')" class="text-sub hover:text-main">Detect Local AI</button>
        </div>
        <div class="flex-1 overflow-y-auto divide-y border-hairline" id="models-list"></div>
      </div>

      <!-- View 5: Extensions & Open VSX -->
      <div id="sidebar-extensions" class="hidden flex-1 flex flex-col min-h-0">
        <div class="h-9 px-3 border-b border-hairline flex items-center justify-between gap-2 shrink-0">
          <div class="flex items-center gap-1">
            <button onclick="setExtTab('installed')" id="ext-tab-installed" class="px-2 py-1 text-[11px] font-medium rounded bg-active-item text-main whitespace-nowrap">Installed</button>
            <button onclick="setExtTab('marketplace')" id="ext-tab-marketplace" class="px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap">Open VSX</button>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button onclick="toggleAddExtensionForm()" class="btn-secondary px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap">
              Custom
            </button>
            <button onclick="toggleSidebarPanel(false)" title="Close Sidebar (Ctrl+B)" class="px-1.5 py-0.5 text-xs text-sub hover:text-main hover-item rounded">×</button>
          </div>
        </div>

        <!-- Custom Extension Builder with instructions.md -->
        <div id="add-ext-form" class="hidden p-3 border-b border-hairline bg-canvas space-y-2 text-xs overflow-y-auto max-h-[420px]">
          <div class="font-medium text-main">Create Custom Extension</div>
          <input id="ext-name" type="text" placeholder="Extension name (e.g. C++ Safety Guide)" class="input-field w-full px-2 py-1.5 text-xs rounded" />
          <input id="ext-files" type="text" value="*" placeholder="File extensions (e.g. cpp,hpp,py or *)" class="input-field w-full px-2 py-1.5 text-xs font-mono rounded" />
          <input id="ext-pattern" type="text" placeholder="Optional regex pattern (e.g. using namespace std)" class="input-field w-full px-2 py-1.5 text-xs font-mono rounded" />
          <div class="grid grid-cols-2 gap-2">
            <select id="ext-category" class="input-field px-2 py-1.5 text-xs rounded">
              <option value="quality">Quality</option>
              <option value="security">Security</option>
              <option value="memory_leak">Memory</option>
            </select>
            <select id="ext-severity" class="input-field px-2 py-1.5 text-xs rounded">
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
              <option value="low">Low</option>
              <option value="info">Note</option>
            </select>
          </div>
          <input id="ext-title" type="text" placeholder="Diagnostic title (if using regex)" class="input-field w-full px-2 py-1.5 text-xs rounded" />
          <input id="ext-fix" type="text" placeholder="Suggested replacement snippet (optional)" class="input-field w-full px-2 py-1.5 text-xs font-mono rounded" />
          <div class="space-y-1">
            <label class="text-[11px] font-medium text-sub" for="ext-instructions-md">instructions.md (rules & agent directives)</label>
            <textarea id="ext-instructions-md" rows="4" placeholder="- avoid: \`eval(\` -> \`JSON.parse(\` - Prevent unsafe code eval&#10;- Enforce RAII containers in all C++ modules." class="input-field w-full px-2 py-1.5 text-xs font-mono rounded resize-y"></textarea>
          </div>
          <div id="add-ext-error" class="hidden text-[11px] text-error"></div>
          <div class="flex items-center justify-end gap-2 pt-1">
            <button onclick="toggleAddExtensionForm(false)" class="px-2 py-1 text-[11px] text-sub hover:text-main">Cancel</button>
            <button onclick="submitAddExtension()" class="btn-primary px-2.5 py-1 text-[11px] font-medium rounded">Install</button>
          </div>
        </div>

        <div id="extensions-list" class="flex-1 overflow-y-auto divide-y border-hairline"></div>

        <!-- Open VSX Marketplace Browser -->
        <div id="marketplace-pane" class="hidden flex-1 flex flex-col min-h-0">
          <div class="p-2.5 border-b border-hairline space-y-2">
            <div class="flex items-center gap-1.5">
              <input id="openvsx-search" type="text" placeholder="Search Open VSX (python, clangd, themes...)" class="input-field flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded" />
              <button onclick="searchOpenVsx()" class="btn-primary px-2.5 py-1.5 text-xs font-medium rounded shrink-0">Go</button>
            </div>
            <div class="flex items-center gap-1 overflow-x-auto text-[11px]">
              <button onclick="quickSearchOpenVsx('python')" class="btn-secondary px-2 py-0.5 rounded whitespace-nowrap">Python</button>
              <button onclick="quickSearchOpenVsx('clangd')" class="btn-secondary px-2 py-0.5 rounded whitespace-nowrap">C++</button>
              <button onclick="quickSearchOpenVsx('eslint')" class="btn-secondary px-2 py-0.5 rounded whitespace-nowrap">ESLint</button>
              <button onclick="quickSearchOpenVsx('prettier')" class="btn-secondary px-2 py-0.5 rounded whitespace-nowrap">Prettier</button>
              <button onclick="quickSearchOpenVsx('github theme')" class="btn-secondary px-2 py-0.5 rounded whitespace-nowrap">Themes</button>
            </div>
          </div>
          <div id="openvsx-results" class="flex-1 overflow-y-auto divide-y border-hairline"></div>
        </div>
      </div>
    </aside>

    <!-- Left Resizer Handle -->
    <div id="resizer-left" class="resizer-v" title="Drag to resize sidebar (double-click to reset)"></div>

    <!-- Center: Monaco Editor + Resizable Terminal/Build/Output Drawer -->
    <main class="flex-1 flex flex-col min-w-0 min-h-0 bg-canvas">
      <!-- Editor Tabs Bar -->
      <div class="h-9 shrink-0 border-b border-hairline bg-panel flex items-center justify-between">
        <div id="editor-tabs" class="flex items-center overflow-x-auto h-full min-w-0"></div>
        <div class="flex items-center gap-1.5 px-3 shrink-0">
          <button onclick="formatActiveFile()" id="format-btn" class="hidden btn-secondary px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0">
            Format
          </button>
          <button onclick="saveActiveFile()" id="save-btn" class="hidden btn-secondary px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0">
            Save
          </button>
        </div>
      </div>

      <!-- Monaco Container -->
      <div id="monaco-container" class="flex-1 min-h-0 relative"></div>

      <!-- Empty State -->
      <div id="editor-empty" class="hidden flex-1 flex items-center justify-center p-8">
        <div class="max-w-sm text-center space-y-4">
          <p class="text-sm font-medium text-main">No file open</p>
          <p class="text-xs text-sub leading-relaxed">
            Open a file from the Explorer, press Ctrl+P for Quick Open, or create a new C++, Python, or React project.
          </p>
          <div class="flex items-center justify-center gap-2.5 pt-1">
            <button onclick="promptInlineCreate('file')" class="btn-primary px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap">
              New File
            </button>
            <button onclick="openFolderModal('scaffold')" class="btn-secondary px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap">
              New Project
            </button>
          </div>
        </div>
      </div>

      <!-- Resizable Bottom Drawer (Terminal / Build & Run / Output) -->
      <div id="resizer-output" class="hidden resizer-h" title="Drag to resize bottom panel"></div>
      <div id="output-drawer" style="height: 200px;" class="hidden shrink-0 bg-panel flex flex-col">
        <div class="h-8 px-3 border-b border-hairline flex items-center justify-between text-xs shrink-0">
          <div class="flex items-center gap-1">
            <button onclick="setDrawerTab('terminal')" id="dtab-terminal" class="px-2.5 py-1 text-[11px] font-medium rounded bg-active-item text-main">Terminal</button>
            <button onclick="setDrawerTab('build')" id="dtab-build" class="px-2.5 py-1 text-[11px] font-medium rounded text-sub hover:text-main">Build & Run</button>
            <button onclick="setDrawerTab('output')" id="dtab-output" class="px-2.5 py-1 text-[11px] font-medium rounded text-sub hover:text-main">Output</button>
          </div>
          <div class="flex items-center gap-2 text-[11px] text-sub">
            <select id="terminal-shell-select" onchange="changeTerminalShell(this.value)" title="Select Terminal Shell (PowerShell, cmd, Git Bash, WSL, bash, zsh)" class="input-field px-2 py-0.5 text-[11px] font-mono rounded max-w-[165px]">
              <option value="">Default Shell</option>
            </select>
            <button onclick="clearCurrentDrawer()" class="hover:text-main">Clear</button>
            <button onclick="toggleOutputDrawer(false)" title="Close Panel (Ctrl+J / Ctrl+\`)" class="hover:text-main">Close</button>
          </div>
        </div>

        <!-- Terminal Pane -->
        <div id="drawer-terminal" class="flex-1 flex flex-col min-h-0 bg-canvas">
          <div id="terminal-history" class="flex-1 overflow-y-auto p-3 font-mono text-xs text-main space-y-1.5 select-text"></div>
          <div class="h-8 px-3 border-t border-hairline flex items-center gap-2 bg-panel shrink-0">
            <span id="terminal-prompt" class="font-mono text-xs text-sub shrink-0">device:${ssrDisplayRoot} $</span>
            <input id="terminal-input" type="text" placeholder="Device shell (PowerShell, cmd, bash, zsh, git, g++, python...)" class="flex-1 bg-transparent font-mono text-xs text-main outline-none" />
          </div>
        </div>

        <!-- Build & Run Pane -->
        <div id="drawer-build" class="hidden flex-1 overflow-y-auto p-3 font-mono text-xs text-main space-y-2 select-text bg-canvas">
          <div class="text-sub">Click Build or Run to compile CMake/C++ targets or execute Python/Node scripts.</div>
        </div>

        <!-- Output Log Pane -->
        <div id="drawer-output" class="hidden flex-1 overflow-y-auto p-3 font-mono text-[11px] text-sub space-y-1 select-text bg-canvas"></div>
      </div>

      <!-- Editor Status Bar -->
      <div class="h-7 shrink-0 px-3 border-t border-hairline bg-panel flex items-center justify-between text-[11px] text-sub tabular-nums">
        <div class="flex items-center gap-2.5 min-w-0 truncate">
          <button onclick="setSidebarView('git')" id="status-git-branch" title="Open Source Control (Git)" class="hover:text-main transition-colors font-mono flex items-center gap-1">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" y1="9" x2="6" y2="21"/></svg>
            <span id="status-git-text">git</span>
          </button>
          <span aria-hidden="true">·</span>
          <span id="status-cursor">Ln 1, Col 1</span>
          <span aria-hidden="true">·</span>
          <span id="status-lang">Plain Text</span>
          <span aria-hidden="true">·</span>
          <button onclick="toggleSidebarPanel()" title="Toggle Left Sidebar (Ctrl+B)" class="hover:text-main transition-colors">Sidebar</button>
          <span aria-hidden="true">·</span>
          <button onclick="openTerminalTab()" title="Toggle Terminal (Ctrl+\`)" class="hover:text-main transition-colors">Terminal</button>
          <span aria-hidden="true">·</span>
          <button onclick="toggleProblemsPanel()" id="status-problems-toggle" title="Toggle Review / Problems (Ctrl+Shift+M)" class="hover:text-main transition-colors">Review / Problems</button>
        </div>
        <div class="flex items-center gap-2.5 shrink-0">
          <div class="flex items-center gap-1" title="Editor Font Size (Ctrl+- / Ctrl+=)">
            <button onclick="adjustFontSize(-1)" class="px-1.5 py-0.5 hover-item rounded text-sub hover:text-main">A-</button>
            <span id="status-font-size" class="font-mono text-main">13px</span>
            <button onclick="adjustFontSize(1)" class="px-1.5 py-0.5 hover-item rounded text-sub hover:text-main">A+</button>
          </div>
          <span aria-hidden="true">·</span>
          <button onclick="openSettingsModal('agents')" id="status-active-ai" class="hover:text-main transition-colors font-mono">
            AI: Local Rule Evaluator
          </button>
          <span aria-hidden="true">·</span>
          <button onclick="openSettingsModal('live')" id="status-live-review" class="hover:text-main transition-colors">
            Live Review: Off
          </button>
          <span aria-hidden="true">·</span>
          <span id="status-save-state">Saved</span>
        </div>
      </div>
    </main>

    <!-- Right Resizer Handle -->
    <div id="resizer-right" class="resizer-v" title="Drag to resize Problems panel (double-click to reset)"></div>

    <!-- Right Inspector: Resizable Problems & Summary -->
    <aside id="right-panel" style="width: 356px;" class="shrink-0 bg-panel flex flex-col min-h-0">
      <div class="h-9 px-3 border-b border-hairline flex items-center justify-between shrink-0">
        <div class="flex items-center gap-1">
          <button onclick="setInspectorTab('problems')" id="tab-problems" class="px-2.5 py-1 text-xs font-medium text-main bg-active-item rounded transition-colors whitespace-nowrap">
            Problems <span id="problems-count" class="ml-1 text-sub tabular-nums">0</span>
          </button>
          <button onclick="setInspectorTab('summary')" id="tab-summary" class="px-2.5 py-1 text-xs font-medium text-sub hover:text-main rounded transition-colors whitespace-nowrap">
            Summary
          </button>
          <button onclick="setInspectorTab('preview')" id="tab-preview" class="px-2 py-1 text-[11px] font-medium text-sub hover:text-main rounded transition-colors whitespace-nowrap">
            Live Preview
          </button>
        </div>
        <div class="flex items-center gap-2.5">
          <button onclick="downloadMarkdownReport()" class="text-xs text-sub hover:text-main transition-colors whitespace-nowrap">
            Export MD
          </button>
          <button onclick="toggleProblemsPanel(false)" title="Hide panel" class="text-xs text-sub hover:text-main">×</button>
        </div>
      </div>

      <!-- Problems View -->
      <div id="panel-problems" class="flex-1 flex flex-col min-h-0">
        <div class="px-3 py-2.5 border-b border-hairline space-y-2 shrink-0">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1 bg-canvas p-0.5 rounded border border-hairline">
              <button onclick="setScopeFilter('file')" id="scope-file" class="px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap">Current File</button>
              <button onclick="setScopeFilter('all')" id="scope-all" class="px-2 py-1 text-[11px] font-medium rounded bg-active-item text-main whitespace-nowrap">All Files</button>
            </div>
            <span id="filtered-label" class="text-[11px] text-sub tabular-nums">0 shown</span>
          </div>
          <div class="flex items-center gap-1 overflow-x-auto">
            <button onclick="setCatFilter('all')" data-cat="all" class="cat-btn px-2 py-1 text-[11px] font-medium rounded bg-active-item text-main whitespace-nowrap">All</button>
            <button onclick="setCatFilter('security')" data-cat="security" class="cat-btn px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap">Security</button>
            <button onclick="setCatFilter('memory_leak')" data-cat="memory_leak" class="cat-btn px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap">Memory</button>
            <button onclick="setCatFilter('quality')" data-cat="quality" class="cat-btn px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap">Quality</button>
            <button onclick="setCatFilter('suggestions')" data-cat="suggestions" class="cat-btn px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap">Suggestions</button>
          </div>
        </div>

        <div id="findings-list" class="flex-1 overflow-y-auto divide-y border-hairline select-text"></div>
      </div>

      <!-- Summary View -->
      <div id="panel-summary" class="hidden flex-1 overflow-y-auto p-4 space-y-5 text-xs select-text">
        <div class="px-2.5 py-2 border border-hairline rounded bg-canvas flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-[10px] uppercase tracking-wider text-sub">Generated By</div>
            <div id="summary-generated-by" class="font-mono text-[11px] text-main truncate">Veriq Reviewer</div>
          </div>
          <button onclick="openSettingsModal('agents')" class="btn-secondary px-2 py-0.5 text-[10px] rounded shrink-0">Switch AI</button>
        </div>
        <div class="flex items-start justify-between gap-2">
          <div class="space-y-1.5 min-w-0">
            <div class="text-[11px] font-medium text-sub">Overall Risk</div>
            <div id="summary-risk" class="text-base font-semibold capitalize"></div>
          </div>
          <button onclick="makeProjectDescription()" class="btn-secondary px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0">
            Make a Description
          </button>
        </div>
        <p id="summary-reason" class="text-sub leading-relaxed"></p>

        <div class="grid grid-cols-3 gap-3 py-3 border-y border-hairline tabular-nums">
          <div>
            <div class="text-[11px] text-sub">Files</div>
            <div id="summary-files" class="text-sm font-semibold text-main mt-0.5">0</div>
          </div>
          <div>
            <div class="text-[11px] text-sub">Est. Tokens</div>
            <div id="summary-tokens" class="text-sm font-semibold text-main mt-0.5">0</div>
          </div>
          <div>
            <div class="text-[11px] text-sub">Duration</div>
            <div id="summary-duration" class="text-sm font-semibold text-main mt-0.5">0s</div>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="text-[11px] font-medium text-sub">Architectural Summary</div>
          <p id="summary-explain" class="text-main leading-relaxed"></p>
        </div>

        <div class="space-y-2.5">
          <div class="text-[11px] font-medium text-sub">Cohorts</div>
          <div id="summary-cohorts" class="space-y-2"></div>
        </div>
      </div>

      <!-- Compact Live / Library Preview View (Toggleable in Settings) -->
      <div id="panel-preview" class="hidden flex-1 flex flex-col min-h-0 select-text">
        <div class="px-3 py-2 border-b border-hairline flex items-center justify-between gap-2 shrink-0 text-[11px]">
          <span id="preview-mode-label" class="font-medium text-sub truncate">Live Runtime Preview</span>
          <div class="flex items-center gap-1.5 shrink-0">
            <button onclick="renderLivePreview()" class="btn-secondary px-2 py-0.5 rounded">Refresh</button>
            <button onclick="runLivePreviewExecution()" id="preview-run-btn" class="btn-primary px-2 py-0.5 rounded">Run</button>
          </div>
        </div>
        <iframe id="live-preview-iframe" sandbox="allow-scripts" class="hidden flex-1 w-full bg-white border-0"></iframe>
        <div id="live-preview-runtime" class="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs"></div>
      </div>
    </aside>
  </div>

  <!-- Dedicated Settings Modal (Clean Navigation, Out of Main Workbench) -->
  <div id="settings-modal" class="hidden fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
    <div class="w-full max-w-4xl h-[580px] bg-elevated border border-hairline rounded-lg overflow-hidden flex flex-col shadow-xl">
      <div class="h-11 px-4 border-b border-hairline bg-panel flex items-center justify-between shrink-0">
        <h2 class="text-sm font-semibold text-main">Settings</h2>
        <button onclick="closeSettingsModal()" class="text-xs text-sub hover:text-main">Close (Esc)</button>
      </div>
      <div class="flex-1 flex min-h-0">
        <!-- Left Settings Nav -->
        <nav class="w-48 shrink-0 border-r border-hairline bg-panel p-2 space-y-1 text-xs">
          <button onclick="setSettingsTab('general')" id="stab-general" class="w-full text-left px-3 py-2 rounded font-medium bg-active-item text-main">Editor & Appearance</button>
          <button onclick="setSettingsTab('live')" id="stab-live" class="w-full text-left px-3 py-2 rounded font-medium text-sub hover:text-main hover-item">Live Review & Preview</button>
          <button onclick="setSettingsTab('description')" id="stab-description" class="w-full text-left px-3 py-2 rounded font-medium text-sub hover:text-main hover-item">Project Description</button>
          <button onclick="setSettingsTab('agents')" id="stab-agents" class="w-full text-left px-3 py-2 rounded font-medium text-sub hover:text-main hover-item">APIs, Agents & Local AI</button>
          <button onclick="setSettingsTab('toolchain')" id="stab-toolchain" class="w-full text-left px-3 py-2 rounded font-medium text-sub hover:text-main hover-item">Toolchain & Paths</button>
          <button onclick="setSettingsTab('env')" id="stab-env" class="w-full text-left px-3 py-2 rounded font-medium text-sub hover:text-main hover-item">Environment Variables</button>
          <button onclick="setSettingsTab('shortcuts')" id="stab-shortcuts" class="w-full text-left px-3 py-2 rounded font-medium text-sub hover:text-main hover-item">Keyboard Shortcuts</button>
        </nav>

        <!-- Settings Content Area -->
        <div class="flex-1 overflow-y-auto p-6 text-xs select-text">

          <!-- Tab 1: General & Editor -->
          <div id="spane-general" class="space-y-6 max-w-lg">
            <div>
              <h3 class="text-sm font-semibold text-main">Editor & Appearance</h3>
              <p class="text-sub mt-0.5">Configure workbench theme, editor font scale, and layout defaults.</p>
            </div>
            <div class="space-y-4">
              <div class="flex items-center justify-between py-2 border-b border-hairline">
                <div>
                  <div class="font-medium text-main">Workbench Theme</div>
                  <div class="text-sub">Light or Dark interface paired with Monaco editor colors</div>
                </div>
                <div class="flex items-center gap-1 p-0.5 bg-panel border border-hairline rounded">
                  <button onclick="setUiTheme('light')" id="theme-btn-light" class="px-3 py-1 rounded text-xs font-medium">Light</button>
                  <button onclick="setUiTheme('dark')" id="theme-btn-dark" class="px-3 py-1 rounded text-xs font-medium">Dark</button>
                </div>
              </div>

              <div class="flex items-center justify-between py-2 border-b border-hairline">
                <div>
                  <div class="font-medium text-main">Editor Font Size</div>
                  <div class="text-sub">Code editor text size (shortcuts: Ctrl+= / Ctrl+- / Ctrl+0)</div>
                </div>
                <div class="flex items-center gap-2">
                  <button onclick="adjustFontSize(-1)" class="btn-secondary px-2.5 py-1 rounded">-</button>
                  <span id="settings-font-size" class="font-mono text-main w-11 text-center">13px</span>
                  <button onclick="adjustFontSize(1)" class="btn-secondary px-2.5 py-1 rounded">+</button>
                </div>
              </div>

              <div class="flex items-center justify-between py-2 border-b border-hairline">
                <div>
                  <div class="font-medium text-main">Tab Size</div>
                  <div class="text-sub">Spaces inserted per indentation level</div>
                </div>
                <select id="set-tabsize" onchange="updateEditorSetting('tabSize', Number(this.value))" class="input-field px-2.5 py-1 rounded">
                  <option value="2">2 spaces</option>
                  <option value="4">4 spaces</option>
                </select>
              </div>

              <div class="flex items-center justify-between py-2 border-b border-hairline">
                <div>
                  <div class="font-medium text-main">Word Wrap</div>
                  <div class="text-sub">Wrap long lines inside the code editor</div>
                </div>
                <input id="set-wordwrap" type="checkbox" onchange="updateEditorSetting('wordWrap', this.checked)" class="w-4 h-4" style="accent-color: var(--text-primary)" />
              </div>
            </div>
          </div>

          <!-- Tab 2: Live Review & Live Preview -->
          <div id="spane-live" class="hidden space-y-6 max-w-lg">
            <div>
              <h3 class="text-sm font-semibold text-main">Live Review & Live Preview</h3>
              <p class="text-sub mt-0.5">Configure automatic file evaluation and toggle the compact Live Preview inspector tab.</p>
            </div>
            <div class="space-y-4">
              <div class="flex items-center justify-between py-3 border-b border-hairline">
                <div>
                  <div class="font-medium text-main">Show Live Preview Tab</div>
                  <div class="text-sub">Displays a small Live Preview tab showing live Web/React render or runtime module execution</div>
                </div>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input id="set-preview-enabled" type="checkbox" onchange="toggleLivePreview(this.checked)" class="w-4 h-4" style="accent-color: var(--text-primary)" />
                  <span id="set-preview-label" class="font-medium text-main">On</span>
                </label>
              </div>

              <div class="flex items-center justify-between py-3 border-b border-hairline">
                <div>
                  <div class="font-medium text-main">Enable Live Review</div>
                  <div class="text-sub">Runs non-blocking evaluation on the active editor file</div>
                </div>
                <label class="flex items-center gap-2 cursor-pointer">
                  <input id="set-live-enabled" type="checkbox" onchange="toggleLiveReview(this.checked)" class="w-4 h-4" style="accent-color: var(--text-primary)" />
                  <span id="set-live-label" class="font-medium text-main">Off</span>
                </label>
              </div>

              <div class="flex items-center justify-between py-3 border-b border-hairline">
                <div>
                  <div class="font-medium text-main">Review Interval</div>
                  <div class="text-sub">How often the active file is evaluated</div>
                </div>
                <select id="set-live-interval" onchange="setLiveReviewInterval(Number(this.value))" class="input-field px-2.5 py-1.5 rounded">
                  <option value="15">Every 15 seconds</option>
                  <option value="30">Every 30 seconds</option>
                  <option value="60">Every 60 seconds</option>
                </select>
              </div>

              <div class="pt-2 flex items-center gap-3">
                <button onclick="runLiveReviewNow()" class="btn-secondary px-3 py-1.5 rounded font-medium">Evaluate Current File Now</button>
                <span id="live-review-last" class="text-sub"></span>
              </div>
            </div>
          </div>

          <!-- Tab: Project Description & Export -->
          <div id="spane-description" class="hidden space-y-5 max-w-lg">
            <div>
              <h3 class="text-sm font-semibold text-main">Project Description & Markdown Export</h3>
              <p class="text-sub mt-0.5">Generate or export a detailed Markdown file documenting how the active project works, its architecture, flaws, and recommended fixes.</p>
            </div>
            <div class="space-y-3 border border-hairline rounded p-4 bg-panel">
              <div class="space-y-1">
                <label class="text-[11px] text-sub" for="desc-filename">Output Markdown Filename</label>
                <input id="desc-filename" type="text" value="PROJECT_DESCRIPTION.md" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
              </div>
              <div class="flex items-center gap-2.5 pt-1">
                <button onclick="exportProjectDescription()" class="btn-primary px-3.5 py-1.5 rounded font-medium">Export Description</button>
                <button onclick="makeProjectDescription(true)" class="btn-secondary px-3.5 py-1.5 rounded font-medium">Make & Save in Workspace</button>
              </div>
              <div id="desc-export-status" class="text-[11px] text-sub"></div>
            </div>
          </div>

          <!-- Tab 3: APIs, Agents & Local AI Auto-Detection -->
          <div id="spane-agents" class="hidden space-y-5">
            <div class="flex items-start justify-between gap-4">
              <div>
                <h3 class="text-sm font-semibold text-main">APIs, Agents & Local Ollama Setup</h3>
                <p class="text-sub mt-0.5">Select your existing cloud API (Google Gemini, Claude, OpenAI) or auto-detect local Ollama / LM Studio servers.</p>
              </div>
              <button onclick="openOrCreateInstructionsMd()" class="btn-secondary px-3 py-1.5 rounded font-medium whitespace-nowrap shrink-0">
                Edit instructions.md
              </button>
            </div>

            <!-- Local Ollama & LLM Server Auto-Detection -->
            <div class="border border-hairline rounded p-3.5 bg-panel space-y-3">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div class="font-medium text-main">Local Ollama & LLM Server Auto-Detection</div>
                  <div class="text-[11px] text-sub">Scans localhost:11434 (Ollama), localhost:1234 (LM Studio), and localhost:8000 (vLLM).</div>
                </div>
                <button onclick="discoverLocalModels()" id="discover-local-btn" class="btn-primary px-3 py-1.5 rounded font-medium whitespace-nowrap">Scan Local Servers</button>
              </div>
              <div class="flex items-center gap-2">
                <input id="discover-custom-url" type="text" placeholder="Optional custom host URL (e.g. http://localhost:11434 or http://192.168.1.10:11434)" class="input-field flex-1 px-2.5 py-1.5 font-mono rounded" />
                <button onclick="discoverLocalModels()" class="btn-secondary px-3 py-1.5 rounded font-medium whitespace-nowrap">Probe URL</button>
              </div>
              <div id="local-discovery-results" class="space-y-2 text-[11px]"></div>
            </div>

            <!-- Existing Cloud & Built-in APIs -->
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="font-medium text-main">Cloud & Built-in Providers</div>
                <div class="flex items-center gap-2">
                  <span class="text-[11px] text-muted-ink">API keys are read securely from server environment / Secrets</span>
                  <button id="open-desktop-env-agents-btn" onclick="openDesktopEnvFile()" class="hidden btn-secondary px-2.5 py-1 text-[11px] rounded font-medium whitespace-nowrap shrink-0" title="Open Veriq's .env file in your default editor">Open .env File</button>
                </div>
              </div>
              <div id="provider-cards-grid" class="grid grid-cols-2 gap-3"></div>
            </div>

            <!-- Customize Instructions / Optional New Profile -->
            <div class="border border-hairline rounded p-3 bg-panel space-y-3">
              <div class="flex items-center justify-between">
                <div class="font-medium text-main" id="agent-form-heading">Customize Agent Instructions or Profile</div>
                <button onclick="toggleAgentEditorForm()" id="toggle-agent-form-btn" class="text-[11px] text-sub hover:text-main">Show Editor</button>
              </div>
              <div id="agent-editor-body" class="hidden space-y-3 pt-1">
                <input id="a-edit-id" type="hidden" />
                <div class="grid grid-cols-2 gap-2">
                  <input id="a-name" type="text" placeholder="Profile name (e.g. Google Gemini Security)" class="input-field w-full px-2.5 py-1.5 rounded" />
                  <input id="a-role" type="text" placeholder="Role (e.g. Security & Memory Auditor)" class="input-field w-full px-2.5 py-1.5 rounded" />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <select id="a-provider" onchange="onAgentProviderChange()" class="input-field w-full px-2.5 py-1.5 rounded">
                    <option value="gemini">Google Gemini</option>
                    <option value="claude">Anthropic Claude</option>
                    <option value="nvidia">NVIDIA NIM (Open API)</option>
                    <option value="ollama">Local Ollama</option>
                    <option value="openai-compatible">OpenAI / Compatible</option>
                    <option value="mock">Offline Rule Evaluator</option>
                  </select>
                  <input id="a-model" type="text" value="gemini-4-hydrogen" placeholder="Model ID (e.g. gemini-4-hydrogen)" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <input id="a-url" type="text" placeholder="Endpoint URL (for Ollama / OpenAI-Compatible)" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
                  <input id="a-env" type="text" value="GEMINI_API_KEY" placeholder="Server Env Var (e.g. GEMINI_API_KEY)" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
                </div>
                <div class="space-y-1">
                  <label class="text-[11px] text-sub" for="a-instructions">Agent Custom Instructions</label>
                  <textarea id="a-instructions" rows="3" placeholder="Focus on pointer ownership, bounds checks, and clean abstractions..." class="input-field w-full px-2.5 py-1.5 font-mono rounded resize-y"></textarea>
                </div>
                <div id="agent-form-error" class="hidden text-[11px] text-error"></div>
                <div class="flex items-center justify-end gap-2">
                  <button onclick="resetAgentForm()" class="px-2.5 py-1 text-sub hover:text-main">Reset</button>
                  <button onclick="saveAgentProfile()" class="btn-primary px-3 py-1.5 rounded font-medium">Save Profile</button>
                </div>
              </div>
              <div class="border-t border-hairline pt-2 space-y-1.5">
                <div class="text-[11px] font-medium text-sub">All Available Profiles</div>
                <div id="settings-agents-list" class="divide-y border-hairline max-h-40 overflow-y-auto"></div>
              </div>
            </div>
          </div>

          <!-- Tab 4: Toolchain & Paths -->
          <div id="spane-toolchain" class="hidden space-y-5 max-w-lg">
            <div>
              <h3 class="text-sm font-semibold text-main">Compiler Toolchain & System Paths</h3>
              <p class="text-sub mt-0.5">Configure compilers, CMake binary, runtimes, and extra PATH folders used by Build & Terminal.</p>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-[11px] text-sub" for="tc-cpp">C++ Compiler</label>
                <input id="tc-cpp" type="text" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-sub" for="tc-c">C Compiler</label>
                <input id="tc-c" type="text" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-sub" for="tc-cmake">CMake Binary</label>
                <input id="tc-cmake" type="text" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-sub" for="tc-std">Default C++ Standard</label>
                <select id="tc-std" class="input-field w-full px-2.5 py-1.5 font-mono rounded">
                  <option value="c++17">C++17</option>
                  <option value="c++20">C++20</option>
                  <option value="c++23">C++23</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-sub" for="tc-py">Python Binary</label>
                <input id="tc-py" type="text" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-sub" for="tc-node">Node Binary</label>
                <input id="tc-node" type="text" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
              </div>
            </div>
            <div class="space-y-1">
              <label class="text-[11px] text-sub" for="tc-paths">Extra PATH Directories (one per line or colon-separated)</label>
              <textarea id="tc-paths" rows="3" placeholder="/usr/local/bin&#10;/opt/homebrew/bin" class="input-field w-full px-2.5 py-1.5 font-mono rounded"></textarea>
            </div>
            <div id="tc-status" class="text-[11px] text-sub"></div>
            <button onclick="saveToolchainSettings()" class="btn-primary px-3.5 py-1.5 rounded font-medium">Save Toolchain & Paths</button>
          </div>

          <!-- Tab 5: Local Environment Variables -->
          <div id="spane-env" class="hidden space-y-4 max-w-2xl">
            <div class="flex items-start justify-between gap-4">
              <div>
                <h3 class="text-sm font-semibold text-main">Workspace Environment Variables</h3>
                <p class="text-sub mt-0.5">Define local environment variables saved to <code class="font-mono">.veriq_cache/settings.json</code> and browser storage. Automatically injected into Build, Run, and Terminal sessions.</p>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button id="open-desktop-env-btn" onclick="openDesktopEnvFile()" class="hidden btn-secondary px-3 py-1.5 rounded font-medium whitespace-nowrap shrink-0" title="Open the installed desktop app .env file in your default text editor">Open .env File</button>
                <button onclick="toggleEnvImportBox()" class="btn-secondary px-3 py-1.5 rounded font-medium whitespace-nowrap shrink-0">Import .env</button>
              </div>
            </div>

            <div id="env-import-box" class="hidden border border-hairline rounded p-3 bg-panel space-y-2">
              <div class="flex items-center justify-between">
                <label class="text-[11px] font-medium text-main" for="env-import-text">Paste KEY=VALUE lines</label>
                <span class="text-[11px] text-muted-ink">Lines starting with # are ignored</span>
              </div>
              <textarea id="env-import-text" rows="4" placeholder="NODE_ENV=development&#10;APP_PORT=8080&#10;DEBUG=true" class="input-field w-full px-2.5 py-1.5 font-mono rounded"></textarea>
              <div class="flex items-center justify-end gap-2">
                <button onclick="toggleEnvImportBox(false)" class="px-2.5 py-1 text-sub hover:text-main">Cancel</button>
                <button onclick="applyEnvImportText()" class="btn-secondary px-3 py-1 rounded font-medium">Add Parsed Variables</button>
              </div>
            </div>

            <div class="border border-hairline rounded bg-panel overflow-hidden">
              <div class="grid grid-cols-12 gap-2 px-3 py-2 border-b border-hairline text-[11px] font-medium text-sub">
                <div class="col-span-5">Variable Name</div>
                <div class="col-span-6">Value</div>
                <div class="col-span-1 text-right"></div>
              </div>
              <div id="env-vars-list" class="divide-y border-hairline max-h-64 overflow-y-auto p-2 space-y-2"></div>
            </div>

            <div class="flex items-center justify-between gap-3 flex-wrap">
              <div class="flex items-center gap-2">
                <button onclick="addEnvVarRow()" class="btn-secondary px-3 py-1.5 rounded font-medium">+ Add Variable</button>
                <button onclick="clearEnvVarRows()" class="px-2.5 py-1.5 text-sub hover:text-main">Clear All</button>
              </div>
              <button onclick="saveEnvVarSettings()" class="btn-primary px-3.5 py-1.5 rounded font-medium">Save Environment Variables</button>
            </div>
            <div id="env-vars-status" class="text-[11px] text-sub"></div>
          </div>

          <!-- Tab 6: Keyboard Shortcuts -->
          <div id="spane-shortcuts" class="hidden space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="text-sm font-semibold text-main">Keyboard Shortcuts</h3>
                <p class="text-sub mt-0.5">Click any binding and press your preferred key combination.</p>
              </div>
              <button onclick="resetShortcuts()" class="btn-secondary px-3 py-1 rounded">Reset Defaults</button>
            </div>
            <div id="shortcuts-table" class="divide-y border-hairline border rounded"></div>
          </div>

        </div>
      </div>
    </div>
  </div>

  <!-- Open / New Project Modal -->
  <div id="folder-modal" class="hidden fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
    <div class="w-full max-w-2xl bg-elevated border border-hairline rounded-lg overflow-hidden shadow-xl">
      <div class="px-4 py-3 border-b border-hairline bg-panel flex items-center justify-between">
        <div class="flex items-center gap-2">
          <button onclick="setFolderModalTab('open')" id="fmtab-open" class="px-2.5 py-1 text-xs font-medium rounded bg-active-item text-main">Open Folder on Disk</button>
          <button onclick="setFolderModalTab('scaffold')" id="fmtab-scaffold" class="px-2.5 py-1 text-xs font-medium rounded text-sub hover:text-main">New Project</button>
        </div>
        <button onclick="closeFolderModal()" class="text-xs text-sub hover:text-main">Close</button>
      </div>

      <!-- Open Existing Tab -->
      <div id="fmpane-open" class="p-4 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
        <!-- Direct Disk Browser (Direct File Access — Zero Upload) -->
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="font-medium text-main">Browse Folder or File on Disk (Direct Access — No Upload)</span>
            <div class="flex items-center gap-1.5">
              <button onclick="browseDiskUp()" id="browse-up-btn" class="btn-secondary px-2 py-0.5 text-[11px] rounded">Up</button>
              <button onclick="browseDiskQuick('home')" class="btn-secondary px-2 py-0.5 text-[11px] rounded">Home (~)</button>
              <button onclick="browseDiskQuick('workspace')" class="btn-secondary px-2 py-0.5 text-[11px] rounded">Workspace</button>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <input id="disk-path-input" type="text" placeholder="/path/to/project or /path/to/file.py" class="input-field flex-1 px-2.5 py-1.5 font-mono rounded" />
            <button onclick="browseEnteredPath()" class="btn-secondary px-3 py-1.5 font-medium rounded whitespace-nowrap">Go</button>
            <button onclick="openEnteredDiskPath()" class="btn-primary px-3 py-1.5 font-medium rounded whitespace-nowrap">Open</button>
          </div>
          <div id="disk-folders-list" class="divide-y border-hairline border rounded bg-canvas max-h-48 overflow-y-auto"></div>
        </div>

        <!-- Workspace & Recent Projects -->
        <div class="space-y-2">
          <div class="font-medium text-sub">Workspace &amp; Recent Projects</div>
          <div id="workspace-folders-list" class="divide-y border-hairline border rounded bg-canvas max-h-36 overflow-y-auto"></div>
        </div>

        <div class="space-y-2">
          <div class="font-medium text-sub">Create Empty Workspace Folder</div>
          <div class="flex items-center gap-2">
            <input id="new-workspace-folder-input" type="text" placeholder="my-folder" class="input-field flex-1 px-2.5 py-1.5 font-mono rounded" />
            <button onclick="createAndOpenWorkspaceFolder()" class="btn-secondary px-3 py-1.5 font-medium rounded whitespace-nowrap">Create</button>
          </div>
        </div>

        <div id="folder-open-error" class="hidden text-[11px] text-error"></div>

        <div id="local-picker-row" class="pt-2 border-t border-hairline flex items-center justify-between gap-3 text-[11px]">
          <span class="text-muted-ink">All edits save directly to files on disk.</span>
          <button onclick="openLocalComputerFolder()" id="native-dir-btn" class="text-sub hover:text-main underline whitespace-nowrap shrink-0">Direct OS Folder Handle</button>
        </div>
      </div>

      <!-- Scaffold New Project Tab (C++ CMake, Python, Web React) -->
      <div id="fmpane-scaffold" class="hidden p-4 space-y-4 text-xs">
        <div class="space-y-2">
          <div class="font-medium text-sub">Select Template</div>
          <div class="grid grid-cols-3 gap-2">
            <button onclick="selectProjectTemplate('cpp')" id="tpl-cpp" class="p-3 text-left border border-hairline rounded bg-active-item space-y-1">
              <div class="font-semibold text-main">C++ (CMake)</div>
              <div class="text-[11px] text-sub">include/, src/, CMakeLists.txt, multi-executables</div>
            </button>
            <button onclick="selectProjectTemplate('python')" id="tpl-python" class="p-3 text-left border border-hairline rounded bg-canvas hover-item space-y-1">
              <div class="font-semibold text-main">Python</div>
              <div class="text-[11px] text-sub">src/, tests/, pyproject.toml, unittest runner</div>
            </button>
            <button onclick="selectProjectTemplate('react')" id="tpl-react" class="p-3 text-left border border-hairline rounded bg-canvas hover-item space-y-1">
              <div class="font-semibold text-main">Web (React)</div>
              <div class="text-[11px] text-sub">index.html, src/App.jsx, package.json</div>
            </button>
          </div>
        </div>
        <div class="space-y-1.5">
          <label class="font-medium text-sub" for="scaffold-name">Project Folder Name</label>
          <input id="scaffold-name" type="text" placeholder="e.g. cpp_engine" class="input-field w-full px-2.5 py-1.5 font-mono rounded" />
        </div>
        <div id="folder-modal-error" class="hidden text-[11px] text-error"></div>
        <div class="flex items-center justify-end gap-2">
          <button onclick="closeFolderModal()" class="px-3 py-1.5 text-sub hover:text-main">Cancel</button>
          <button onclick="createScaffoldedProject()" class="btn-primary px-3.5 py-1.5 font-medium rounded">Create Project</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Install App Guide Modal (shown when browser doesn't trigger native beforeinstallprompt) -->
  <div id="install-app-modal" class="hidden fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
    <div class="w-full max-w-md bg-elevated border border-hairline rounded-lg overflow-hidden shadow-xl">
      <div class="px-4 py-3 border-b border-hairline bg-panel flex items-center justify-between">
        <h3 class="text-sm font-semibold text-main">Install Veriq as an App</h3>
        <button onclick="closeInstallAppModal()" class="text-xs text-sub hover:text-main">Close</button>
      </div>
      <div class="p-4 space-y-3 text-xs text-sub leading-relaxed">
        <p id="install-guide-text" class="text-main"></p>
        <div class="p-2.5 border border-hairline rounded bg-canvas space-y-1.5">
          <div class="text-[11px] font-medium text-main">Desktop Window Launch</div>
          <div class="font-mono text-[11px] text-sub break-all" id="install-app-url">http://localhost:3000</div>
          <div class="flex items-center gap-2 pt-1">
            <button onclick="copyInstallUrl()" id="copy-install-url-btn" class="btn-secondary px-2.5 py-1 text-[11px] rounded">Copy App URL</button>
            <button onclick="copyDesktopLaunchCmd()" id="copy-desktop-cmd-btn" class="btn-secondary px-2.5 py-1 text-[11px] rounded">Copy Chrome App Command</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Extension instructions.md Modal -->
  <div id="ext-md-modal" class="hidden fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
    <div class="w-full max-w-xl bg-elevated border border-hairline rounded-lg overflow-hidden shadow-xl flex flex-col">
      <div class="px-4 py-3 border-b border-hairline bg-panel flex items-center justify-between">
        <h3 class="text-sm font-semibold text-main" id="ext-md-title">Extension instructions.md</h3>
        <button onclick="closeExtMdModal()" class="text-xs text-sub hover:text-main">Close</button>
      </div>
      <div class="p-4 space-y-3 text-xs">
        <p class="text-sub">Write markdown guidelines and executable directives (e.g. <code class="font-mono">avoid: \`pattern\` -> \`replacement\` - Reason</code>).</p>
        <textarea id="ext-md-textarea" rows="10" class="input-field w-full p-2.5 font-mono text-xs rounded resize-y"></textarea>
        <div class="flex items-center justify-end gap-2">
          <button onclick="closeExtMdModal()" class="px-3 py-1.5 text-sub hover:text-main">Cancel</button>
          <button onclick="saveExtMdModal()" class="btn-primary px-3.5 py-1.5 font-medium rounded">Save instructions.md</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Quick Open & Command Palette Modal (Ctrl+P / Ctrl+Shift+P) -->
  <div id="palette-modal" class="hidden fixed inset-0 z-50 bg-black/30 flex items-start justify-center pt-16 p-4">
    <div class="w-full max-w-lg bg-elevated border border-hairline rounded-lg overflow-hidden shadow-xl">
      <div class="p-2.5 border-b border-hairline">
        <input id="palette-input" type="text" placeholder="Type a file name or > command..." class="input-field w-full px-3 py-2 text-xs font-mono rounded" />
      </div>
      <div id="palette-results" class="max-h-72 overflow-y-auto divide-y border-hairline text-xs"></div>
    </div>
  </div>

  <!-- Inline Delete Confirmation Modal -->
  <div id="delete-modal" class="hidden fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
    <div class="w-full max-w-sm bg-elevated border border-hairline rounded-lg p-4 space-y-4 shadow-xl">
      <div class="space-y-1">
        <h3 class="text-sm font-semibold text-main">Delete <span id="delete-target-name" class="font-mono"></span>?</h3>
        <p class="text-xs text-sub">This removes the selected file or folder from the active workspace.</p>
      </div>
      <div class="flex items-center justify-end gap-2">
        <button onclick="closeDeleteModal()" class="px-3 py-1.5 text-xs font-medium text-sub hover:text-main">Cancel</button>
        <button onclick="confirmDeleteEntry()" class="px-3 py-1.5 text-xs font-medium text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded transition-colors">Delete</button>
      </div>
    </div>
  </div>

  <!-- Git Diff Viewer Modal -->
  <div id="git-diff-modal" class="hidden fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
    <div class="w-full max-w-3xl max-h-[82vh] bg-elevated border border-hairline rounded-lg overflow-hidden shadow-2xl flex flex-col">
      <div class="px-4 py-2.5 border-b border-hairline bg-panel flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs font-semibold text-main font-mono truncate" id="git-diff-title">Git Diff</div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button onclick="openFile(state.pendingDiffFile); closeGitDiffModal();" id="git-diff-open-btn" class="btn-secondary px-2.5 py-1 text-[11px] rounded">Open File</button>
          <button onclick="closeGitDiffModal()" class="text-xs text-sub hover:text-main">Close</button>
        </div>
      </div>
      <pre id="git-diff-body" class="flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed bg-canvas text-main select-text"></pre>
    </div>
  </div>

  <!-- Non-blocking Toast Container -->
  <div id="toast-container" class="fixed bottom-10 right-4 z-50 flex flex-col gap-2 max-w-md pointer-events-none"></div>

  <script src="/monaco/vs/loader.js"></script>
  <script>
    const INITIAL_REPORT = ${initialReportJson};
    const INITIAL_MODELS = ${initialModelsJson};
    const INITIAL_EXTENSIONS = ${initialExtensionsJson};
    const INITIAL_ENV = ${initialEnvJson};
    const INITIAL_SERVER_SETTINGS = ${initialServerSettingsJson};
    const INITIAL_SESSION = ${initialSessionJson};

    const DEFAULT_SHORTCUTS = {
      saveFile: 'Mod+S',
      quickOpen: 'Mod+P',
      commandPalette: 'Mod+Shift+P',
      goToLine: 'Mod+G',
      buildTarget: 'Mod+Shift+B',
      runTarget: 'F5',
      runReview: 'Mod+Shift+R',
      toggleTerminal: 'Mod+\`',
      toggleBottomPanel: 'Mod+J',
      toggleSidebar: 'Mod+B',
      toggleGit: 'Mod+Shift+G',
      toggleProblems: 'Mod+Shift+M',
      toggleWordWrap: 'Alt+Z',
      openSettings: 'Mod+,',
      fontSizeUp: 'Mod+=',
      fontSizeDown: 'Mod+-',
      fontSizeReset: 'Mod+0',
    };

    const SHORTCUT_LABELS = {
      saveFile: 'Save Active File',
      quickOpen: 'Quick Open File',
      commandPalette: 'Command Palette',
      goToLine: 'Go to Line',
      buildTarget: 'Build Active Target (CMake)',
      runTarget: 'Run Active Target',
      runReview: 'Run Workspace Review',
      toggleTerminal: 'Toggle Integrated Terminal',
      toggleBottomPanel: 'Toggle Bottom Drawer',
      toggleSidebar: 'Toggle Left Sidebar',
      toggleGit: 'Open Source Control (Git)',
      toggleProblems: 'Toggle Review / Problems Panel',
      toggleWordWrap: 'Toggle Word Wrap',
      openSettings: 'Open Settings',
      fontSizeUp: 'Increase Editor Font Size',
      fontSizeDown: 'Decrease Editor Font Size',
      fontSizeReset: 'Reset Editor Font Size',
    };

    function loadClientPrefs() {
      const defaults = {
        theme: 'dark',
        fontSize: 13,
        tabSize: 2,
        wordWrap: false,
        liveReviewEnabled: false,
        liveReviewIntervalSec: 30,
        livePreviewEnabled: true,
        shortcuts: { ...DEFAULT_SHORTCUTS },
      };
      try {
        const v2Raw = localStorage.getItem('veriq.prefs.v2');
        if (v2Raw) {
          const parsed = JSON.parse(v2Raw);
          return {
            ...defaults,
            ...parsed,
            theme: parsed.theme === 'light' ? 'light' : 'dark',
            livePreviewEnabled: parsed.livePreviewEnabled !== false,
            shortcuts: { ...DEFAULT_SHORTCUTS, ...(parsed.shortcuts || {}) },
          };
        }
        // Migrate non-theme settings from v1 without inheriting old white default
        const v1Raw = JSON.parse(localStorage.getItem('veriq.prefs') || '{}');
        return {
          ...defaults,
          fontSize: v1Raw.fontSize || defaults.fontSize,
          tabSize: v1Raw.tabSize || defaults.tabSize,
          wordWrap: Boolean(v1Raw.wordWrap),
          liveReviewEnabled: Boolean(v1Raw.liveReviewEnabled),
          liveReviewIntervalSec: v1Raw.liveReviewIntervalSec || defaults.liveReviewIntervalSec,
          shortcuts: { ...DEFAULT_SHORTCUTS, ...(v1Raw.shortcuts || {}) },
        };
      } catch {
        return defaults;
      }
    }

    const state = {
      mode: 'workspace',
      rootName: INITIAL_SESSION.activeRoot || 'demo_repo',
      displayRootName: INITIAL_SESSION.displayName || 'demo_repo',
      tree: [],
      expandedFolders: new Set(),
      openTabs: [],
      activeFile: null,
      report: INITIAL_REPORT,
      reviewError: (INITIAL_REPORT && INITIAL_REPORT.llm_error) ? INITIAL_REPORT.llm_error : null,
      reviewGeneration: 0,
      models: INITIAL_MODELS,
      envStatus: INITIAL_ENV,
      selectedModelId: INITIAL_SESSION.selectedModelId || 'mock-default',
      localDiscoveryLoaded: false,
      extensions: INITIAL_EXTENSIONS,
      extTab: 'installed',
      marketplaceResults: [],
      workspaceSymbols: [],
      liveSuggestionsByFile: new Map(),
      targets: [],
      selectedTargetId: '',
      sidebarView: 'explorer',
      inspectorTab: 'problems',
      drawerTab: 'terminal',
      scopeFilter: 'all',
      catFilter: 'all',
      inlineCreateMode: null,
      renamingPath: null,
      pendingDeletePath: null,
      pendingExtMdId: null,
      selectedTemplate: 'cpp',
      browseDirMeta: null,
      localHandles: new Map(),
      localRootHandle: null,
      localFiles: new Map(),
      reviewing: false,
      savingInFlight: false,
      liveReviewBusy: false,
      liveReviewTimer: null,
      deferredInstallPrompt: null,
      monacoReady: false,
      monacoEditor: null,
      monacoApi: null,
      suppressModelChange: false,
      modelTestStatus: new Map(),
      fixedFindings: new Map(),
      fixErrors: new Map(),
      activeThemeId: null,
      prefs: loadClientPrefs(),
      serverSettings: INITIAL_SERVER_SETTINGS,
      terminalHistory: [],
      terminalHistoryIdx: -1,
      terminalPromptText: 'device:' + (INITIAL_SESSION.displayName || 'demo_repo') + ' $',
      terminalSessionId: 'term-' + Math.random().toString(36).slice(2, 9),
      availableShells: [],
      activeShell: '',
      gitStatus: null,
      pendingDiffFile: null,
      recordingShortcutKey: null,
      nvidiaLiveModels: [],
    };

    const IGNORE_NAMES = new Set([
      '.git', 'node_modules', 'dist', 'build', '__pycache__', '.venv', 'venv', '.veriq_cache', '.DS_Store'
    ]);

    function savePrefs() {
      try { localStorage.setItem('veriq.prefs.v2', JSON.stringify(state.prefs)); } catch {}
    }

    function escapeHtml(text) {
      return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    let activeReviewAbortController = null;

    function showToast(message, type = 'info', durationMs = 4500) {
      const box = document.getElementById('toast-container');
      if (!box || !message) return;
      const el = document.createElement('div');
      const borderColor = type === 'error' ? 'var(--sev-critical)' : type === 'success' ? 'var(--sev-ok)' : 'var(--border-hairline)';
      const titleColor = type === 'error' ? 'var(--sev-critical)' : type === 'success' ? 'var(--sev-ok)' : 'var(--text-primary)';
      el.className = 'pointer-events-auto bg-elevated border rounded px-3 py-2 shadow-lg text-xs flex items-start justify-between gap-3';
      el.style.borderColor = borderColor;
      el.innerHTML = '<div class="leading-snug break-words" style="color:' + titleColor + '">' + escapeHtml(message) + '</div>' +
        '<button type="button" class="text-sub hover:text-main shrink-0 leading-none">×</button>';
      const closeBtn = el.querySelector('button');
      if (closeBtn) closeBtn.onclick = () => el.remove();
      box.appendChild(el);
      while (box.children.length > 4) box.firstElementChild.remove();
      if (durationMs > 0) {
        setTimeout(() => { if (el.parentNode) el.remove(); }, durationMs);
      }
    }

    async function readJsonSafe(res) {
      const text = await res.text();
      if (!text) return {};
      const trimmed = text.trim();
      if (trimmed.startsWith('<')) {
        const titleMatch = text.match(/<title[^>]*>([^<]+)<\\/title>/i);
        const titleHint = titleMatch ? (' [' + titleMatch[1].trim() + ']') : '';
        throw new Error('Server returned HTML' + titleHint + ' instead of JSON (HTTP ' + res.status + ').');
      }
      try {
        return JSON.parse(text);
      } catch {
        if (!res.ok) {
          return { error: trimmed.slice(0, 220) || ('HTTP ' + res.status) };
        }
        throw new Error('Invalid JSON response (HTTP ' + res.status + '): ' + trimmed.slice(0, 120));
      }
    }

    // Theme & Font Size
    function applyUiTheme() {
      const isDark = state.prefs.theme === 'dark';
      document.documentElement.classList.toggle('dark', isDark);
      const lb = document.getElementById('theme-btn-light');
      const db = document.getElementById('theme-btn-dark');
      if (lb && db) {
        lb.className = !isDark ? 'px-3 py-1 rounded text-xs font-medium bg-active-item text-main' : 'px-3 py-1 rounded text-xs font-medium text-sub';
        db.className = isDark ? 'px-3 py-1 rounded text-xs font-medium bg-active-item text-main' : 'px-3 py-1 rounded text-xs font-medium text-sub';
      }
      if (state.monacoReady && state.monacoApi) {
        if (state.activeThemeId) {
          state.monacoApi.editor.setTheme(state.activeThemeId);
        } else {
          state.monacoApi.editor.setTheme(isDark ? 'veriq-dark' : 'veriq-light');
        }
      }
    }

    function setUiTheme(theme) {
      state.prefs.theme = theme === 'dark' ? 'dark' : 'light';
      state.activeThemeId = null;
      savePrefs();
      applyUiTheme();
    }

    function applyEditorPrefs() {
      const fs = Math.max(10, Math.min(28, Number(state.prefs.fontSize || 13)));
      state.prefs.fontSize = fs;
      const el1 = document.getElementById('status-font-size');
      const el2 = document.getElementById('settings-font-size');
      if (el1) el1.textContent = fs + 'px';
      if (el2) el2.textContent = fs + 'px';
      const tsEl = document.getElementById('set-tabsize');
      if (tsEl) tsEl.value = String(state.prefs.tabSize || 2);
      const wwEl = document.getElementById('set-wordwrap');
      if (wwEl) wwEl.checked = Boolean(state.prefs.wordWrap);

      if (state.monacoEditor) {
        state.monacoEditor.updateOptions({
          fontSize: fs,
          lineHeight: Math.round(fs * 1.65),
          tabSize: Number(state.prefs.tabSize || 2),
          wordWrap: state.prefs.wordWrap || isExtEnabled('veriq.editor-minimap') ? 'on' : 'off',
        });
      }
    }

    function adjustFontSize(delta) {
      if (delta === 0) state.prefs.fontSize = 13;
      else state.prefs.fontSize = Math.max(10, Math.min(28, (state.prefs.fontSize || 13) + delta));
      savePrefs();
      applyEditorPrefs();
    }

    function updateEditorSetting(key, val) {
      state.prefs[key] = val;
      savePrefs();
      applyEditorPrefs();
    }

    // Live Review & Live Preview Tab Settings
    function applyLivePreviewSetting() {
      const enabled = state.prefs.livePreviewEnabled !== false;
      const tabBtn = document.getElementById('tab-preview');
      if (tabBtn) tabBtn.classList.toggle('hidden', !enabled);
      const cb = document.getElementById('set-preview-enabled');
      const lbl = document.getElementById('set-preview-label');
      if (cb) cb.checked = enabled;
      if (lbl) lbl.textContent = enabled ? 'On' : 'Off';
      if (!enabled && state.inspectorTab === 'preview') {
        setInspectorTab('problems');
      }
    }

    function toggleLivePreview(enabled) {
      state.prefs.livePreviewEnabled = Boolean(enabled);
      savePrefs();
      applyLivePreviewSetting();
      if (state.prefs.livePreviewEnabled && state.inspectorTab === 'preview') {
        renderLivePreview();
      }
      logOutput('Live Preview tab ' + (enabled ? 'enabled' : 'disabled'));
    }

    function syncLiveReviewStatusUi() {
      const enabled = Boolean(state.prefs.liveReviewEnabled);
      const interval = Number(state.prefs.liveReviewIntervalSec || 30);
      const btn = document.getElementById('status-live-review');
      if (btn) btn.textContent = enabled ? ('Live Review: On (' + interval + 's)') : 'Live Review: Off';
      const cb = document.getElementById('set-live-enabled');
      const lbl = document.getElementById('set-live-label');
      const sel = document.getElementById('set-live-interval');
      if (cb) cb.checked = enabled;
      if (lbl) lbl.textContent = enabled ? 'On' : 'Off';
      if (sel) sel.value = String(interval);
      applyLivePreviewSetting();
    }

    function scheduleLiveReviewTimer() {
      if (state.liveReviewTimer) {
        clearInterval(state.liveReviewTimer);
        state.liveReviewTimer = null;
      }
      syncLiveReviewStatusUi();
      if (!state.prefs.liveReviewEnabled) return;
      const ms = Math.max(10, Number(state.prefs.liveReviewIntervalSec || 30)) * 1000;
      state.liveReviewTimer = setInterval(() => {
        runLiveReviewNow(true);
      }, ms);
    }

    function toggleLiveReview(enabled) {
      state.prefs.liveReviewEnabled = Boolean(enabled);
      savePrefs();
      scheduleLiveReviewTimer();
      logOutput('Live Review ' + (enabled ? 'enabled (' + (state.prefs.liveReviewIntervalSec || 30) + 's interval)' : 'disabled'));
    }

    function setLiveReviewInterval(sec) {
      state.prefs.liveReviewIntervalSec = Number(sec || 30);
      savePrefs();
      scheduleLiveReviewTimer();
    }

    async function runLiveReviewNow(silent = false) {
      const tab = getActiveTab();
      if (!tab || state.liveReviewBusy || state.reviewing) return;
      state.liveReviewBusy = true;
      const lbl = document.getElementById('live-review-last');
      if (lbl) lbl.textContent = 'Evaluating ' + tab.path + '...';

      try {
        let instructionsMd = '';
        if (state.mode === 'local' && state.localFiles.has('instructions.md')) {
          instructionsMd = state.localFiles.get('instructions.md') || '';
        }
        const res = await fetch('/api/review/file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            root: state.mode === 'workspace' ? state.rootName : undefined,
            path: tab.path,
            content: tab.content,
            instructionsMd,
            modelId: state.selectedModelId || undefined,
          })
        });
        const data = await readJsonSafe(res);
        if (res.ok) {
          const existing = (state.report && state.report.findings) || [];
          const others = existing.filter(f => f.file !== tab.path);
          if (!state.report) state.report = { findings: [] };
          state.report.findings = [...(data.findings || []), ...others];
          renderTree();
          syncMonacoMarkers();
          renderFindings();
          const ts = new Date().toLocaleTimeString([], { hour12: false });
          const genBy = data.generated_by
            ? (data.generated_by.agentName + ' (' + data.generated_by.modelId + ')')
            : getActiveModelLabel();
          if (lbl) lbl.textContent = 'Last checked ' + tab.path + ' via ' + genBy + ' at ' + ts;
          if (!silent) logOutput('Live Review (' + genBy + ') evaluated ' + tab.path + ': ' + (data.findings || []).length + ' findings');
        } else {
          const msg = data.error || ('HTTP ' + res.status);
          if (lbl) lbl.textContent = 'Live Review error: ' + msg;
          if (!silent) {
            logOutput('Live Review error: ' + msg);
            showToast('Live Review: ' + msg, 'error');
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (lbl) lbl.textContent = 'Live Review error: ' + msg;
        if (!silent) showToast('Live Review: ' + msg, 'error');
      } finally {
        state.liveReviewBusy = false;
      }
    }

    // Drawer: Terminal, Build & Run, Output
    function logOutput(msg) {
      const box = document.getElementById('drawer-output');
      const row = document.createElement('div');
      const ts = new Date().toLocaleTimeString([], { hour12: false });
      row.textContent = '[' + ts + '] ' + msg;
      box.appendChild(row);
      box.scrollTop = box.scrollHeight;
    }

    function setDrawerTab(tabName) {
      state.drawerTab = tabName;
      ['terminal', 'build', 'output'].forEach(t => {
        document.getElementById('drawer-' + t).classList.toggle('hidden', t !== tabName);
        document.getElementById('dtab-' + t).className = t === tabName
          ? 'px-2.5 py-1 text-[11px] font-medium rounded bg-active-item text-main'
          : 'px-2.5 py-1 text-[11px] font-medium rounded text-sub hover:text-main';
      });
      if (tabName === 'terminal') {
        setTimeout(() => document.getElementById('terminal-input').focus(), 20);
      }
    }

    function openTerminalTab() {
      toggleOutputDrawer(true);
      setDrawerTab('terminal');
    }

    function clearCurrentDrawer() {
      if (state.drawerTab === 'terminal') document.getElementById('terminal-history').innerHTML = '';
      else if (state.drawerTab === 'build') document.getElementById('drawer-build').innerHTML = '';
      else document.getElementById('drawer-output').innerHTML = '';
    }

    function toggleOutputDrawer(force) {
      const drawer = document.getElementById('output-drawer');
      const resizer = document.getElementById('resizer-output');
      const willShow = typeof force === 'boolean' ? force : drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden', !willShow);
      resizer.classList.toggle('hidden', !willShow);
      if (state.monacoEditor) setTimeout(() => state.monacoEditor.layout(), 20);
    }

    function toggleSidebarPanel(force) {
      const sb = document.getElementById('left-sidebar');
      const rs = document.getElementById('resizer-left');
      const willShow = typeof force === 'boolean' ? force : sb.classList.contains('hidden');
      sb.classList.toggle('hidden', !willShow);
      rs.classList.toggle('hidden', !willShow);
      if (state.monacoEditor) setTimeout(() => state.monacoEditor.layout(), 20);
    }

    function toggleProblemsPanel(force) {
      const panel = document.getElementById('right-panel');
      const resizer = document.getElementById('resizer-right');
      const willShow = typeof force === 'boolean' ? force : panel.classList.contains('hidden');
      panel.classList.toggle('hidden', !willShow);
      resizer.classList.toggle('hidden', !willShow);
      if (state.monacoEditor) setTimeout(() => state.monacoEditor.layout(), 20);
    }

    function closeAllTopMenus() {
      document.querySelectorAll('.vmenu-pop').forEach((el) => el.classList.add('hidden'));
    }

    function toggleTopMenu(name, ev) {
      if (ev) ev.stopPropagation();
      const target = document.getElementById('vmenu-' + name);
      if (!target) return;
      const wasHidden = target.classList.contains('hidden');
      closeAllTopMenus();
      if (wasHidden) target.classList.remove('hidden');
    }

    document.addEventListener('click', (e) => {
      if (!e.target || !e.target.closest || !e.target.closest('.vmenu-wrap')) {
        closeAllTopMenus();
      }
    });

    function runEditorCommand(actionId) {
      if (!state.monacoEditor) return;
      state.monacoEditor.focus();
      if (actionId === 'undo') { state.monacoEditor.trigger('menu', 'undo', null); return; }
      if (actionId === 'redo') { state.monacoEditor.trigger('menu', 'redo', null); return; }
      const action = state.monacoEditor.getAction(actionId);
      if (action) action.run();
      else state.monacoEditor.trigger('menu', actionId, null);
    }

    function toggleWordWrapShortcut() {
      updateEditorSetting('wordWrap', !state.prefs.wordWrap);
      showToast('Word Wrap: ' + (state.prefs.wordWrap ? 'On' : 'Off'), 'info', 1800);
    }

    function initResizers() {
      const leftPanel = document.getElementById('left-sidebar');
      const rightPanel = document.getElementById('right-panel');
      const outputPanel = document.getElementById('output-drawer');

      try {
        const lw = Number(localStorage.getItem('veriq.leftWidth'));
        if (lw >= 180 && lw <= 520) leftPanel.style.width = lw + 'px';
        const rw = Number(localStorage.getItem('veriq.rightWidth'));
        if (rw >= 240 && rw <= 720) rightPanel.style.width = rw + 'px';
        const oh = Number(localStorage.getItem('veriq.outputHeight'));
        if (oh >= 110 && oh <= 440) outputPanel.style.height = oh + 'px';
      } catch {}

      function setupHorizontalDrag(resizerId, panel, minW, maxW, isRightSide, storageKey, defaultW) {
        const resizer = document.getElementById(resizerId);
        resizer.addEventListener('dblclick', () => {
          panel.style.width = defaultW + 'px';
          try { localStorage.setItem(storageKey, String(defaultW)); } catch {}
          if (state.monacoEditor) state.monacoEditor.layout();
        });

        resizer.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const startX = e.clientX;
          const startW = panel.getBoundingClientRect().width;
          resizer.classList.add('dragging');
          document.body.style.cursor = 'col-resize';

          const onMove = (ev) => {
            const delta = isRightSide ? (startX - ev.clientX) : (ev.clientX - startX);
            const nextW = Math.max(minW, Math.min(maxW, Math.round(startW + delta)));
            panel.style.width = nextW + 'px';
            if (state.monacoEditor) state.monacoEditor.layout();
          };
          const onUp = () => {
            resizer.classList.remove('dragging');
            document.body.style.cursor = '';
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            try { localStorage.setItem(storageKey, String(parseInt(panel.style.width, 10))); } catch {}
          };
          document.addEventListener('mousemove', onMove);
          document.addEventListener('mouseup', onUp);
        });
      }

      setupHorizontalDrag('resizer-left', leftPanel, 180, 520, false, 'veriq.leftWidth', 268);
      setupHorizontalDrag('resizer-right', rightPanel, 240, 720, true, 'veriq.rightWidth', 356);

      const outResizer = document.getElementById('resizer-output');
      outResizer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startY = e.clientY;
        const startH = outputPanel.getBoundingClientRect().height;
        outResizer.classList.add('dragging');
        document.body.style.cursor = 'row-resize';
        const onMove = (ev) => {
          const nextH = Math.max(110, Math.min(440, Math.round(startH + (startY - ev.clientY))));
          outputPanel.style.height = nextH + 'px';
          if (state.monacoEditor) state.monacoEditor.layout();
        };
        const onUp = () => {
          outResizer.classList.remove('dragging');
          document.body.style.cursor = '';
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
          try { localStorage.setItem('veriq.outputHeight', String(parseInt(outputPanel.style.height, 10))); } catch {}
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      });
    }

    // Build Targets, CMake & Terminal Execution
    async function refreshBuildTargets() {
      if (state.mode !== 'workspace') {
        state.targets = [];
        renderBuildTargets();
        return;
      }
      try {
        const res = await fetch('/api/build/targets?root=' + encodeURIComponent(state.rootName));
        const data = await readJsonSafe(res);
        if (res.ok) {
          state.targets = data.targets || [];
          if (!state.targets.some(t => t.id === state.selectedTargetId)) {
            state.selectedTargetId = state.targets[0]?.id || '';
          }
          renderBuildTargets();
        }
      } catch {}
    }

    function renderBuildTargets() {
      const sel = document.getElementById('header-target-select');
      const list = document.getElementById('targets-list');
      sel.innerHTML = '';
      if (state.targets.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No targets';
        sel.appendChild(opt);
      } else {
        for (const t of state.targets) {
          const opt = document.createElement('option');
          opt.value = t.id;
          opt.textContent = t.name;
          if (t.id === state.selectedTargetId) opt.selected = true;
          sel.appendChild(opt);
        }
      }
      sel.onchange = () => {
        state.selectedTargetId = sel.value;
        renderBuildTargets();
      };

      list.innerHTML = '';
      if (state.targets.length === 0) {
        list.innerHTML = '<div class="p-3 text-xs text-sub">No executable targets yet. Click New Target or scaffold a C++/Python/React project.</div>';
        return;
      }

      for (const t of state.targets) {
        const active = t.id === state.selectedTargetId;
        const row = document.createElement('div');
        row.className = 'p-3 space-y-1.5 ' + (active ? 'bg-active-item' : 'hover-item');
        row.innerHTML = \`
          <div class="flex items-center justify-between gap-2">
            <button class="sel-target-btn text-left text-xs font-medium text-main truncate">\${escapeHtml(t.name)}</button>
            <span class="text-[11px] font-mono text-sub shrink-0">\${escapeHtml(t.kind)}</span>
          </div>
          <div class="text-[11px] font-mono text-muted-ink truncate">\${escapeHtml(t.command || (t.sources || []).join(', '))}</div>
          <div class="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
            <div class="flex items-center gap-2">
              <button class="build-one-btn text-sub hover:text-main">Build</button>
              <button class="run-one-btn font-medium text-main hover:underline">Run</button>
            </div>
            <div class="flex items-center gap-2">
              <button class="edit-one-btn text-sub hover:text-main">Edit</button>
              <button class="del-one-btn text-sub hover-error">Remove</button>
            </div>
          </div>
        \`;
        row.querySelector('.sel-target-btn').onclick = () => { state.selectedTargetId = t.id; renderBuildTargets(); };
        row.querySelector('.build-one-btn').onclick = () => buildActiveTarget(t.id);
        row.querySelector('.run-one-btn').onclick = () => runActiveTarget(t.id);
        row.querySelector('.edit-one-btn').onclick = () => editBuildTarget(t);
        row.querySelector('.del-one-btn').onclick = () => deleteBuildTarget(t.id);
        list.appendChild(row);
      }
    }

    function toggleAddTargetForm(force) {
      const el = document.getElementById('add-target-form');
      document.getElementById('add-target-error').classList.add('hidden');
      const show = typeof force === 'boolean' ? force : el.classList.contains('hidden');
      el.classList.toggle('hidden', !show);
      if (show) {
        document.getElementById('target-form-title').textContent = 'Create Executable Target';
        document.getElementById('t-id').value = '';
        document.getElementById('t-name').value = '';
      }
    }

    function onTargetKindChange() {
      const k = document.getElementById('t-kind').value;
      document.getElementById('t-cmd').classList.toggle('hidden', k !== 'custom');
      document.getElementById('t-sources').classList.toggle('hidden', k === 'custom');
      document.getElementById('t-includes').classList.toggle('hidden', k !== 'cmake' && k !== 'cpp' && k !== 'c');
      document.getElementById('t-flags').classList.toggle('hidden', k !== 'cmake' && k !== 'cpp' && k !== 'c');
      if (k === 'python') document.getElementById('t-sources').value = 'src/main.py';
      else if (k === 'node') document.getElementById('t-sources').value = 'scripts/dev-check.mjs';
      else if (k === 'cmake' || k === 'cpp') document.getElementById('t-sources').value = 'src/main.cpp, src/app.cpp';
    }

    function editBuildTarget(t) {
      document.getElementById('add-target-form').classList.remove('hidden');
      document.getElementById('target-form-title').textContent = 'Edit Target: ' + t.name;
      document.getElementById('t-id').value = t.id;
      document.getElementById('t-name').value = t.name;
      document.getElementById('t-kind').value = t.kind;
      onTargetKindChange();
      document.getElementById('t-sources').value = (t.sources || []).join(', ');
      document.getElementById('t-includes').value = (t.includeDirs || []).join(', ');
      document.getElementById('t-flags').value = (t.flags || []).join(', ');
      document.getElementById('t-args').value = (t.args || []).join(', ');
      document.getElementById('t-cmd').value = t.command || '';
    }

    async function submitBuildTarget() {
      const errEl = document.getElementById('add-target-error');
      errEl.classList.add('hidden');
      const existingId = document.getElementById('t-id').value.trim();
      const name = document.getElementById('t-name').value.trim();
      if (!name) { errEl.textContent = 'Target name is required.'; errEl.classList.remove('hidden'); return; }
      const id = existingId || name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
      const target = {
        id,
        name,
        kind: document.getElementById('t-kind').value,
        sources: document.getElementById('t-sources').value.split(',').map(s => s.trim()).filter(Boolean),
        includeDirs: document.getElementById('t-includes').value.split(',').map(s => s.trim()).filter(Boolean),
        flags: document.getElementById('t-flags').value.split(',').map(s => s.trim()).filter(Boolean),
        args: document.getElementById('t-args').value.split(',').map(s => s.trim()).filter(Boolean),
        outputName: id,
        command: document.getElementById('t-cmd').value.trim() || undefined,
      };
      const next = state.targets.filter(x => x.id !== id);
      next.push(target);

      try {
        const res = await fetch('/api/build/targets', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ root: state.rootName, targets: next })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) { errEl.textContent = data.error || 'Failed to save target'; errEl.classList.remove('hidden'); return; }
        state.targets = data.targets;
        state.selectedTargetId = id;
        toggleAddTargetForm(false);
        renderBuildTargets();
      } catch (err) {
        errEl.textContent = String(err);
        errEl.classList.remove('hidden');
      }
    }

    async function deleteBuildTarget(id) {
      const next = state.targets.filter(t => t.id !== id);
      try {
        const res = await fetch('/api/build/targets', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ root: state.rootName, targets: next })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          const msg = data.error || ('Failed to remove target (HTTP ' + res.status + ')');
          logOutput(msg);
          showToast(msg, 'error');
          return;
        }
        state.targets = data.targets;
        if (state.selectedTargetId === id) state.selectedTargetId = state.targets[0]?.id || '';
        renderBuildTargets();
      } catch (err) {
        const msg = 'Failed to remove target: ' + (err instanceof Error ? err.message : String(err));
        logOutput(msg);
        showToast(msg, 'error');
      }
    }

    function renderExecResultIntoBuildDrawer(title, data) {
      toggleOutputDrawer(true);
      setDrawerTab('build');
      const box = document.getElementById('drawer-build');
      const block = document.createElement('div');
      block.className = 'border-b border-hairline pb-3 space-y-1';
      const statusTxt = data.ok ? 'Succeeded' : ('Failed (exit ' + data.exitCode + ')');
      const statusColor = data.ok ? 'color: var(--sev-ok)' : 'color: var(--sev-critical)';
      block.innerHTML = \`
        <div class="flex items-center justify-between gap-2">
          <span class="font-semibold text-main">\${escapeHtml(title)}</span>
          <span style="\${statusColor}">\${escapeHtml(statusTxt)} · \${data.durationMs || 0}ms</span>
        </div>
        <div class="text-sub">$ \${escapeHtml(data.command || '')}</div>
        \${data.stdout ? '<pre class="whitespace-pre-wrap text-main bg-panel p-2 rounded border border-hairline">' + escapeHtml(data.stdout) + '</pre>' : ''}
        \${data.stderr ? '<pre class="whitespace-pre-wrap text-error bg-panel p-2 rounded border border-hairline">' + escapeHtml(data.stderr) + '</pre>' : ''}
      \`;
      if (Array.isArray(data.diagnostics) && data.diagnostics.length > 0) {
        const diagBox = document.createElement('div');
        diagBox.className = 'space-y-1 pt-1';
        for (const d of data.diagnostics) {
          const btn = document.createElement('button');
          btn.className = 'block text-left text-[11px] hover:underline text-sub hover:text-main';
          btn.textContent = d.file + ':' + d.line + ':' + d.column + ' — ' + d.severity + ': ' + d.message;
          btn.onclick = () => openFile(d.file, d.line);
          diagBox.appendChild(btn);
        }
        block.appendChild(diagBox);
      }
      box.appendChild(block);
      box.scrollTop = box.scrollHeight;
    }

    async function buildActiveTarget(overrideId) {
      if (state.mode !== 'workspace') { logOutput('Switch to a workspace folder to compile targets.'); return; }
      const targetId = overrideId || state.selectedTargetId;
      try {
        const res = await fetch('/api/build/compile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ root: state.rootName, targetId })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          renderExecResultIntoBuildDrawer('Build ' + (targetId || 'default'), { ok: false, exitCode: 1, command: 'build', stderr: data.error || 'Build request failed' });
          return;
        }
        renderExecResultIntoBuildDrawer('Build ' + (targetId || 'default'), data);
        await refreshTree();
      } catch (err) {
        renderExecResultIntoBuildDrawer('Build ' + (targetId || 'default'), { ok: false, exitCode: 1, command: 'build', stderr: String(err) });
      }
    }

    async function runActiveTarget(overrideId) {
      if (state.mode !== 'workspace') { logOutput('Switch to a workspace folder to run targets.'); return; }
      const targetId = overrideId || state.selectedTargetId;
      try {
        const res = await fetch('/api/build/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ root: state.rootName, targetId })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          renderExecResultIntoBuildDrawer('Run ' + (targetId || 'default'), { ok: false, exitCode: 1, command: 'run', stderr: data.error || 'Run request failed' });
          return;
        }
        renderExecResultIntoBuildDrawer('Run ' + (targetId || 'default'), data);
        await refreshTree();
      } catch (err) {
        renderExecResultIntoBuildDrawer('Run ' + (targetId || 'default'), { ok: false, exitCode: 1, command: 'run', stderr: String(err) });
      }
    }

    // Integrated Device Terminal & Shell Selector
    function renderTerminalShellOptions(info) {
      const sel = document.getElementById('terminal-shell-select');
      if (!sel || !info) return;
      if (Array.isArray(info.availableShells) && info.availableShells.length > 0) {
        state.availableShells = info.availableShells;
      }
      if (info.shell) {
        state.activeShell = info.shell;
      }
      const list = state.availableShells || [];
      if (list.length === 0) return;
      sel.innerHTML = '';
      for (const sh of list) {
        const opt = document.createElement('option');
        opt.value = sh.path;
        opt.textContent = sh.label;
        if (state.activeShell && sh.path.toLowerCase() === state.activeShell.toLowerCase()) {
          opt.selected = true;
        }
        sel.appendChild(opt);
      }
    }

    async function changeTerminalShell(shellPath) {
      if (!shellPath) return;
      state.activeShell = shellPath;
      if (state.mode !== 'workspace') return;
      try {
        const res = await fetch('/api/terminal/shell', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ root: state.rootName, sessionId: state.terminalSessionId, shell: shellPath })
        });
        if (res.ok) {
          const info = await readJsonSafe(res);
          renderTerminalShellOptions(info);
          state.terminalPromptText = (info.user || 'dev') + '@' + (info.host || 'device') + ':' + (info.relCwd || state.rootName) + ' $';
          const el = document.getElementById('terminal-prompt');
          if (el) el.textContent = state.terminalPromptText;
          const match = (info.availableShells || []).find((s) => s.path === info.shell);
          showToast('Terminal shell: ' + (match ? match.label : info.shell), 'info', 2000);
        }
      } catch {}
    }

    async function refreshTerminalPrompt() {
      if (state.mode !== 'workspace') {
        state.terminalPromptText = 'local:' + state.rootName + ' $';
        const el = document.getElementById('terminal-prompt');
        if (el) el.textContent = state.terminalPromptText;
        return;
      }
      try {
        const res = await fetch('/api/terminal/info?root=' + encodeURIComponent(state.rootName) + '&sessionId=' + encodeURIComponent(state.terminalSessionId));
        if (res.ok) {
          const info = await readJsonSafe(res);
          state.terminalPromptText = (info.user || 'dev') + '@' + (info.host || 'device') + ':' + (info.relCwd || state.rootName) + ' $';
          const el = document.getElementById('terminal-prompt');
          if (el) el.textContent = state.terminalPromptText;
          renderTerminalShellOptions(info);
        }
      } catch {}
    }

    const termInput = document.getElementById('terminal-input');
    termInput.addEventListener('keydown', async (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        document.getElementById('terminal-history').innerHTML = '';
        return;
      }
      if (e.key === 'ArrowUp') {
        if (state.terminalHistory.length > 0) {
          e.preventDefault();
          state.terminalHistoryIdx = Math.max(0, state.terminalHistoryIdx === -1 ? state.terminalHistory.length - 1 : state.terminalHistoryIdx - 1);
          termInput.value = state.terminalHistory[state.terminalHistoryIdx];
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        if (state.terminalHistoryIdx !== -1) {
          e.preventDefault();
          if (state.terminalHistoryIdx >= state.terminalHistory.length - 1) {
            state.terminalHistoryIdx = -1;
            termInput.value = '';
          } else {
            state.terminalHistoryIdx++;
            termInput.value = state.terminalHistory[state.terminalHistoryIdx];
          }
        }
        return;
      }
      if (e.key !== 'Enter') return;
      const cmd = termInput.value.trim();
      termInput.value = '';
      if (!cmd) return;
      if (cmd === 'clear' || cmd === 'cls') { document.getElementById('terminal-history').innerHTML = ''; return; }
      state.terminalHistory.push(cmd);
      state.terminalHistoryIdx = -1;

      const hist = document.getElementById('terminal-history');
      const entry = document.createElement('div');
      entry.className = 'space-y-1';
      entry.innerHTML = '<div class="text-sub">' + escapeHtml(state.terminalPromptText || (state.rootName + ' $')) + ' <span class="text-main">' + escapeHtml(cmd) + '</span></div>';
      hist.appendChild(entry);

      if (state.mode !== 'workspace') {
        const err = document.createElement('div');
        err.className = 'text-error';
        err.textContent = 'Device shell commands require a workspace folder (use File / Open Folder).';
        entry.appendChild(err);
        return;
      }

      try {
        const res = await fetch('/api/terminal/exec', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ root: state.rootName, command: cmd, sessionId: state.terminalSessionId, shell: state.activeShell || undefined })
        });
        const data = await readJsonSafe(res);
        if (data.user || data.relCwd) {
          state.terminalPromptText = (data.user || 'dev') + '@' + (data.host || 'device') + ':' + (data.relCwd || state.rootName) + ' $';
          document.getElementById('terminal-prompt').textContent = state.terminalPromptText;
        }
        renderTerminalShellOptions(data);
        if (data.stdout) {
          const out = document.createElement('pre');
          out.className = 'whitespace-pre-wrap text-main';
          out.textContent = data.stdout;
          entry.appendChild(out);
        }
        if (data.stderr || !res.ok) {
          const err = document.createElement('pre');
          err.className = 'whitespace-pre-wrap text-error';
          err.textContent = data.stderr || data.error || 'Command failed';
          entry.appendChild(err);
        }
        hist.scrollTop = hist.scrollHeight;
        await refreshTree();
        refreshGitStatus();
        if (state.inspectorTab === 'preview') renderLivePreview();
      } catch (err) {
        const errEl = document.createElement('pre');
        errEl.className = 'whitespace-pre-wrap text-error';
        errEl.textContent = String(err);
        entry.appendChild(errEl);
      }
    });

    // Settings Modal
    function openSettingsModal(tab = 'general') {
      document.getElementById('settings-modal').classList.remove('hidden');
      setSettingsTab(tab);
      loadServerToolchainUi();
      loadLocalEnvVarsUi();
      renderSettingsAgents();
      renderShortcutsTable();
      if (tab === 'agents') {
        discoverLocalModels();
      }
    }

    function closeSettingsModal() {
      state.recordingShortcutKey = null;
      document.getElementById('settings-modal').classList.add('hidden');
    }

    function setSettingsTab(tab) {
      ['general', 'live', 'description', 'agents', 'toolchain', 'env', 'shortcuts'].forEach(t => {
        const pane = document.getElementById('spane-' + t);
        const btn = document.getElementById('stab-' + t);
        if (pane) pane.classList.toggle('hidden', t !== tab);
        if (btn) {
          btn.className = t === tab
            ? 'w-full text-left px-3 py-2 rounded font-medium bg-active-item text-main'
            : 'w-full text-left px-3 py-2 rounded font-medium text-sub hover:text-main hover-item';
        }
      });
      if (tab === 'agents' && !state.localDiscoveryLoaded) {
        discoverLocalModels();
      }
    }

    function loadServerToolchainUi() {
      const tc = (state.serverSettings && state.serverSettings.toolchain) || {};
      document.getElementById('tc-cpp').value = tc.cppCompiler || 'g++';
      document.getElementById('tc-c').value = tc.cCompiler || 'gcc';
      document.getElementById('tc-cmake').value = tc.cmakeBin || 'cmake';
      document.getElementById('tc-std').value = tc.defaultCppStd || 'c++17';
      document.getElementById('tc-py').value = tc.pythonBin || 'python3';
      document.getElementById('tc-node').value = tc.nodeBin || 'node';
      document.getElementById('tc-paths').value = (tc.extraPaths || []).join('\\n');
    }

    let draftEnvVars = [];

    function readLocalEnvVarsBackup() {
      try {
        const raw = localStorage.getItem('veriq.envVars.v1');
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.key === 'string') : [];
      } catch {
        return [];
      }
    }

    function writeLocalEnvVarsBackup(list) {
      try {
        localStorage.setItem('veriq.envVars.v1', JSON.stringify(list || []));
      } catch {}
    }

    function loadLocalEnvVarsUi() {
      const serverVars = (state.serverSettings && Array.isArray(state.serverSettings.envVars))
        ? state.serverSettings.envVars
        : [];
      draftEnvVars = serverVars.map(v => ({ key: String(v.key || ''), value: String(v.value || '') }));
      if (draftEnvVars.length === 0) {
        draftEnvVars = [{ key: '', value: '' }];
      }
      const statusEl = document.getElementById('env-vars-status');
      if (statusEl) statusEl.textContent = '';
      renderEnvVarRows();
    }

    function syncDraftEnvVarsFromDom() {
      const listEl = document.getElementById('env-vars-list');
      if (!listEl) return;
      const rows = listEl.querySelectorAll('[data-env-row]');
      const next = [];
      rows.forEach(row => {
        const kInput = row.querySelector('.env-key-input');
        const vInput = row.querySelector('.env-val-input');
        next.push({
          key: kInput ? kInput.value : '',
          value: vInput ? vInput.value : '',
        });
      });
      draftEnvVars = next;
    }

    function renderEnvVarRows() {
      const listEl = document.getElementById('env-vars-list');
      if (!listEl) return;
      listEl.innerHTML = '';
      if (draftEnvVars.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'py-4 text-center text-[11px] text-sub';
        empty.textContent = 'No local environment variables configured. Click "+ Add Variable" to add one.';
        listEl.appendChild(empty);
        return;
      }
      draftEnvVars.forEach((item, idx) => {
        const row = document.createElement('div');
        row.setAttribute('data-env-row', String(idx));
        row.className = 'grid grid-cols-12 gap-2 items-center pt-2 first:pt-0';

        const keyWrap = document.createElement('div');
        keyWrap.className = 'col-span-5';
        const keyInput = document.createElement('input');
        keyInput.type = 'text';
        keyInput.placeholder = 'VAR_NAME';
        keyInput.value = item.key || '';
        keyInput.className = 'env-key-input input-field w-full px-2.5 py-1.5 font-mono rounded';
        keyWrap.appendChild(keyInput);

        const valWrap = document.createElement('div');
        valWrap.className = 'col-span-6';
        const valInput = document.createElement('input');
        valInput.type = 'text';
        valInput.placeholder = 'value';
        valInput.value = item.value || '';
        valInput.className = 'env-val-input input-field w-full px-2.5 py-1.5 font-mono rounded';
        valWrap.appendChild(valInput);

        const actWrap = document.createElement('div');
        actWrap.className = 'col-span-1 flex justify-end';
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.textContent = '×';
        delBtn.title = 'Remove variable';
        delBtn.className = 'px-2 py-1 text-sub hover-error rounded';
        delBtn.onclick = () => removeEnvVarRow(idx);
        actWrap.appendChild(delBtn);

        row.appendChild(keyWrap);
        row.appendChild(valWrap);
        row.appendChild(actWrap);
        listEl.appendChild(row);
      });
    }

    function addEnvVarRow() {
      syncDraftEnvVarsFromDom();
      draftEnvVars.push({ key: '', value: '' });
      renderEnvVarRows();
      const inputs = document.querySelectorAll('#env-vars-list .env-key-input');
      if (inputs.length > 0) inputs[inputs.length - 1].focus();
    }

    function removeEnvVarRow(idx) {
      syncDraftEnvVarsFromDom();
      draftEnvVars.splice(idx, 1);
      renderEnvVarRows();
    }

    function clearEnvVarRows() {
      draftEnvVars = [];
      renderEnvVarRows();
      const statusEl = document.getElementById('env-vars-status');
      if (statusEl) {
        statusEl.textContent = 'Cleared rows. Click "Save Environment Variables" to apply.';
        statusEl.style.color = 'var(--text-secondary)';
      }
    }

    function toggleEnvImportBox(forceState) {
      const box = document.getElementById('env-import-box');
      if (!box) return;
      const show = typeof forceState === 'boolean' ? forceState : box.classList.contains('hidden');
      box.classList.toggle('hidden', !show);
      if (show) {
        const ta = document.getElementById('env-import-text');
        if (ta) ta.focus();
      }
    }

    function applyEnvImportText() {
      const ta = document.getElementById('env-import-text');
      const statusEl = document.getElementById('env-vars-status');
      if (!ta) return;
      syncDraftEnvVarsFromDom();
      const lines = ta.value.split(/\\r?\\n/);
      const existing = draftEnvVars.filter(v => v.key.trim() !== '');
      const map = new Map(existing.map(v => [v.key.trim(), v.value]));
      let added = 0;
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const clean = line.startsWith('export ') ? line.slice(7).trim() : line;
        const eqIdx = clean.indexOf('=');
        if (eqIdx <= 0) continue;
        const k = clean.slice(0, eqIdx).trim();
        let v = clean.slice(eqIdx + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
          v = v.slice(1, -1);
        }
        if (k) {
          map.set(k, v);
          added++;
        }
      }
      draftEnvVars = Array.from(map.entries()).map(([key, value]) => ({ key, value }));
      if (draftEnvVars.length === 0) draftEnvVars = [{ key: '', value: '' }];
      renderEnvVarRows();
      ta.value = '';
      toggleEnvImportBox(false);
      if (statusEl) {
        statusEl.textContent = 'Parsed ' + added + ' variable(s). Click "Save Environment Variables" to persist.';
        statusEl.style.color = 'var(--text-secondary)';
      }
    }

    async function saveEnvVarSettings() {
      syncDraftEnvVarsFromDom();
      const statusEl = document.getElementById('env-vars-status');
      const payloadVars = draftEnvVars
        .map(v => ({ key: String(v.key || '').trim(), value: String(v.value || '') }))
        .filter(v => v.key.length > 0);
      try {
        const res = await fetch('/api/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ envVars: payloadVars })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          statusEl.textContent = data.error || 'Failed to save environment variables';
          statusEl.style.color = 'var(--sev-critical)';
          return;
        }
        state.serverSettings = data;
        writeLocalEnvVarsBackup(data.envVars || []);
        loadLocalEnvVarsUi();
        await refreshServerModelsEnv();
        statusEl.textContent = 'Saved ' + ((data.envVars || []).length) + ' environment variable(s) and updated server env.';
        statusEl.style.color = 'var(--sev-ok)';
      } catch (err) {
        statusEl.textContent = String(err);
        statusEl.style.color = 'var(--sev-critical)';
      }
    }

    async function refreshServerModelsEnv() {
      try {
        const res = await fetch('/api/models');
        if (!res.ok) return;
        const data = await readJsonSafe(res);
        if (Array.isArray(data.models)) {
          state.models = data.models;
          state.envStatus = data.envStatus || state.envStatus;
          renderModelSelect();
          renderModelsList();
          renderProviderCards();
        }
      } catch {}
    }

    async function openDesktopEnvFile() {
      const statusEl = document.getElementById('env-vars-status');
      const desktop = window.veriqDesktop;
      if (!desktop || typeof desktop.openEnvFile !== 'function') {
        if (statusEl) {
          statusEl.textContent = 'Desktop .env opener is only available inside the Veriq desktop app.';
          statusEl.style.color = 'var(--sev-medium)';
        }
        return;
      }
      try {
        const result = await desktop.openEnvFile();
        if (result && result.ok) {
          const msg = result.revealedOnly
            ? 'Revealed ' + result.path + ' — open it in a text editor, save keys, and return here.'
            : 'Opened ' + result.path + ' — save your changes and return here to apply.';
          if (statusEl) {
            statusEl.textContent = msg;
            statusEl.style.color = 'var(--sev-ok)';
          }
          logOutput('[Desktop] ' + msg);
        } else {
          const errMsg = (result && result.error) || 'Could not open .env file.';
          if (statusEl) {
            statusEl.textContent = errMsg;
            statusEl.style.color = 'var(--sev-critical)';
          }
          logOutput('[Desktop] ' + errMsg);
        }
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = String(err);
          statusEl.style.color = 'var(--sev-critical)';
        }
      }
    }

    async function saveToolchainSettings() {
      const statusEl = document.getElementById('tc-status');
      const rawPaths = document.getElementById('tc-paths').value.split(/[\\n:]+/).map(s => s.trim()).filter(Boolean);
      try {
        const res = await fetch('/api/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            toolchain: {
              cppCompiler: document.getElementById('tc-cpp').value.trim(),
              cCompiler: document.getElementById('tc-c').value.trim(),
              cmakeBin: document.getElementById('tc-cmake').value.trim(),
              defaultCppStd: document.getElementById('tc-std').value,
              pythonBin: document.getElementById('tc-py').value.trim(),
              nodeBin: document.getElementById('tc-node').value.trim(),
              extraPaths: rawPaths,
            }
          })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          statusEl.textContent = data.error || 'Failed to save toolchain';
          statusEl.style.color = 'var(--sev-critical)';
          return;
        }
        state.serverSettings = data;
        statusEl.textContent = 'Toolchain & PATH settings saved.';
        statusEl.style.color = 'var(--sev-ok)';
      } catch (err) {
        statusEl.textContent = String(err);
        statusEl.style.color = 'var(--sev-critical)';
      }
    }

    function onAgentProviderChange() {
      const p = document.getElementById('a-provider').value;
      if (p === 'gemini') { document.getElementById('a-model').value = 'gemini-4-hydrogen'; document.getElementById('a-url').value = ''; document.getElementById('a-env').value = 'GEMINI_API_KEY'; }
      else if (p === 'claude') { document.getElementById('a-model').value = 'claude-3-5-sonnet-20241022'; document.getElementById('a-url').value = ''; document.getElementById('a-env').value = 'ANTHROPIC_API_KEY'; }
      else if (p === 'nvidia') { document.getElementById('a-model').value = 'nvidia/nemotron-3.5-super-vl-120b-a12b'; document.getElementById('a-url').value = 'https://integrate.api.nvidia.com/v1'; document.getElementById('a-env').value = 'NVIDIA_API_KEY'; }
      else if (p === 'ollama') { document.getElementById('a-model').value = 'qwen2.5-coder:7b'; document.getElementById('a-url').value = 'http://localhost:11434'; document.getElementById('a-env').value = ''; }
      else if (p === 'openai-compatible') { document.getElementById('a-model').value = 'local-model'; document.getElementById('a-url').value = 'http://localhost:1234/v1'; document.getElementById('a-env').value = 'LOCAL_API_KEY'; }
      else { document.getElementById('a-model').value = 'mock-evaluator'; document.getElementById('a-url').value = ''; document.getElementById('a-env').value = ''; }
    }

    function resetAgentForm() {
      document.getElementById('agent-form-heading').textContent = 'Add New Agent / Model';
      document.getElementById('a-edit-id').value = '';
      document.getElementById('a-name').value = '';
      document.getElementById('a-role').value = '';
      document.getElementById('a-instructions').value = '';
      document.getElementById('agent-form-error').classList.add('hidden');
    }

    function toggleAgentEditorForm(forceState) {
      const body = document.getElementById('agent-editor-body');
      const btn = document.getElementById('toggle-agent-form-btn');
      if (!body || !btn) return;
      const show = typeof forceState === 'boolean' ? forceState : body.classList.contains('hidden');
      body.classList.toggle('hidden', !show);
      btn.textContent = show ? 'Hide Editor' : 'Show Editor';
    }

    function setActiveModel(id) {
      state.selectedModelId = id;
      try { localStorage.setItem('veriq.selectedModelId', id); } catch {}
      syncSessionToServer();
      renderModelSelect();
      renderModelsList();
      renderSettingsAgents();
      updateStatusFooter();
    }

    function getActiveModelLabel() {
      const m = state.models.find(x => x.id === state.selectedModelId);
      if (!m) return 'Veriq Reviewer';
      return m.name + ' (' + m.modelId + ')';
    }

    function editAgentInSettings(m) {
      toggleAgentEditorForm(true);
      document.getElementById('agent-form-heading').textContent = 'Edit Profile: ' + m.name;
      document.getElementById('a-edit-id').value = m.id;
      document.getElementById('a-name').value = m.name;
      document.getElementById('a-role').value = m.role || '';
      const isNvidia = m.providerType === 'openai-compatible' && (m.baseUrl || '').includes('integrate.api.nvidia.com');
      document.getElementById('a-provider').value = isNvidia ? 'nvidia' : m.providerType;
      document.getElementById('a-model').value = m.modelId;
      document.getElementById('a-url').value = m.baseUrl || '';
      document.getElementById('a-env').value = m.envKeyVar || '';
      document.getElementById('a-instructions').value = m.systemInstructions || '';
    }

    async function saveAgentProfile() {
      const errEl = document.getElementById('agent-form-error');
      errEl.classList.add('hidden');
      const editId = document.getElementById('a-edit-id').value.trim();
      const rawProv = document.getElementById('a-provider').value;
      const payload = {
        name: document.getElementById('a-name').value.trim(),
        role: document.getElementById('a-role').value.trim(),
        providerType: rawProv === 'nvidia' ? 'openai-compatible' : rawProv,
        modelId: document.getElementById('a-model').value.trim(),
        baseUrl: document.getElementById('a-url').value.trim() || undefined,
        envKeyVar: document.getElementById('a-env').value.trim() || undefined,
        systemInstructions: document.getElementById('a-instructions').value,
      };
      const url = editId ? ('/api/models/' + encodeURIComponent(editId)) : '/api/models';
      const method = editId ? 'PATCH' : 'POST';
      try {
        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          errEl.textContent = data.error || 'Failed to save agent';
          errEl.classList.remove('hidden');
          return;
        }
        state.models = data.models;
        state.envStatus = data.envStatus;
        resetAgentForm();
        setActiveModel(data.model.id);
      } catch (err) {
        errEl.textContent = String(err);
        errEl.classList.remove('hidden');
      }
    }

    async function confirmAndActivateModel(id) {
      const m = state.models.find(x => x.id === id);
      const sel = document.getElementById('model-select');
      if (sel) sel.disabled = true;
      state.modelTestStatus.set(id, { ok: true, pending: true, message: 'Waiting for AI reply to confirm...' });
      renderModelsList();
      renderSettingsAgents();
      try {
        const res = await fetch('/api/models/' + encodeURIComponent(id) + '/test', { method: 'POST' });
        const data = await readJsonSafe(res);
        if (!res.ok && !data.message) {
          data.ok = false;
          data.message = data.error || ('HTTP ' + res.status);
        }
        state.modelTestStatus.set(id, data);
        if (data.ok) {
          setActiveModel(id);
          const msg = 'AI active: ' + (m ? m.name : id);
          logOutput('AI reply confirmed [' + (m ? m.name : id) + ']: ' + (data.message || 'OK'));
          showToast(msg, 'success', 2600);
          return true;
        }
        const failMsg = data.message || data.error || 'Model confirmation failed';
        renderModelSelect();
        renderModelsList();
        renderSettingsAgents();
        logOutput('AI confirmation failed [' + (m ? m.name : id) + ']: ' + failMsg);
        showToast((m ? m.name + ': ' : '') + failMsg, 'error', 5500);
        return false;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        state.modelTestStatus.set(id, { ok: false, message: msg });
        renderModelSelect();
        renderModelsList();
        renderSettingsAgents();
        logOutput('AI confirmation error [' + (m ? m.name : id) + ']: ' + msg);
        showToast((m ? m.name + ': ' : '') + msg, 'error', 5500);
        return false;
      } finally {
        if (sel) sel.disabled = false;
      }
    }

    async function updateAndUseProviderCard(profileId, newModelId, newBaseUrl, verifyReply = true) {
      const patch = {};
      if (newModelId && newModelId.trim()) patch.modelId = newModelId.trim();
      if (typeof newBaseUrl === 'string' && newBaseUrl.trim()) patch.baseUrl = newBaseUrl.trim();
      if (Object.keys(patch).length > 0) {
        try {
          const res = await fetch('/api/models/' + encodeURIComponent(profileId), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch)
          });
          const data = await readJsonSafe(res);
          if (res.ok && data.models) {
            state.models = data.models;
            state.envStatus = data.envStatus;
          }
        } catch {}
      }
      if (verifyReply) {
        await confirmAndActivateModel(profileId);
      } else {
        setActiveModel(profileId);
      }
    }

    async function discoverLocalModels() {
      state.localDiscoveryLoaded = true;
      const box = document.getElementById('local-discovery-results');
      const btn = document.getElementById('discover-local-btn');
      const customInput = document.getElementById('discover-custom-url');
      const customUrl = customInput ? customInput.value.trim() : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Scanning...'; }
      if (box) box.innerHTML = '<div class="text-sub">Probing local Ollama & OpenAI-compatible servers...</div>';

      const discovered = [];
      const seenServers = new Set();

      // 1. Probe from Veriq backend
      try {
        const q = customUrl ? ('?customUrl=' + encodeURIComponent(customUrl)) : '';
        const res = await fetch('/api/models/discover-local' + q);
        const data = await readJsonSafe(res);
        if (res.ok && Array.isArray(data.servers)) {
          for (const srv of data.servers) {
            const key = srv.kind + '::' + srv.baseUrl;
            if (!seenServers.has(key)) {
              seenServers.add(key);
              discovered.push({ ...srv, origin: 'server' });
            }
          }
        }
      } catch {}

      // 2. Also probe browser-local Ollama / LM Studio in case user runs Veriq locally or exposes CORS
      const browserCandidates = [];
      if (customUrl) {
        browserCandidates.push({ kind: customUrl.endsWith('/v1') ? 'openai-compatible' : 'ollama', url: customUrl.replace(/\\/+$/, '') });
      }
      if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        browserCandidates.push({ kind: 'ollama', url: 'http://localhost:11434' });
        browserCandidates.push({ kind: 'openai-compatible', url: 'http://localhost:1234/v1' });
      }
      for (const cand of browserCandidates) {
        const key = cand.kind + '::' + cand.url;
        if (seenServers.has(key)) continue;
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 1200);
          const endpoint = cand.kind === 'ollama' ? (cand.url + '/api/tags') : (cand.url + '/models');
          const r = await fetch(endpoint, { signal: ctrl.signal });
          clearTimeout(t);
          if (r.ok) {
            const j = await readJsonSafe(r);
            const models = cand.kind === 'ollama'
              ? (j.models || []).map(m => ({ id: m.name || m.model || '', label: m.name || m.model || '' })).filter(m => m.id)
              : (j.data || []).map(m => ({ id: m.id || '', label: m.id || '' })).filter(m => m.id);
            seenServers.add(key);
            discovered.push({
              kind: cand.kind,
              label: cand.kind === 'ollama' ? 'Ollama (Browser)' : 'Local Server (Browser)',
              baseUrl: cand.url,
              online: true,
              models,
              origin: 'browser',
            });
          }
        } catch {}
      }

      if (btn) { btn.disabled = false; btn.textContent = 'Scan Local Servers'; }
      renderDiscoveredLocalServers(discovered);
    }

    function renderDiscoveredLocalServers(servers) {
      const box = document.getElementById('local-discovery-results');
      if (!box) return;
      box.innerHTML = '';
      if (!servers || servers.length === 0) {
        box.innerHTML = '<div class="p-2.5 border border-hairline rounded bg-canvas text-sub">No local Ollama or LM Studio server detected on localhost:11434 / 1234. Start <code class="font-mono">ollama serve</code> or enter a reachable URL above and click Probe URL.</div>';
        return;
      }

      for (const srv of servers) {
        const card = document.createElement('div');
        card.className = 'p-2.5 border border-hairline rounded bg-canvas space-y-2';
        const header = document.createElement('div');
        header.className = 'flex items-center justify-between gap-2';
        header.innerHTML = '<div class="font-medium text-main">' + escapeHtml(srv.label) + ' <span class="font-mono text-sub">(' + escapeHtml(srv.baseUrl) + ')</span></div>' +
          '<span style="color: var(--sev-ok)" class="font-mono shrink-0">Online · ' + (srv.models ? srv.models.length : 0) + ' model(s)</span>';
        card.appendChild(header);

        if (!srv.models || srv.models.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'text-sub';
          empty.textContent = srv.kind === 'ollama'
            ? 'Ollama is running, but no models are pulled yet (run: ollama pull qwen2.5-coder:7b).'
            : 'Server online, no models listed.';
          card.appendChild(empty);
        } else {
          const list = document.createElement('div');
          list.className = 'flex flex-wrap gap-1.5';
          for (const mod of srv.models) {
            const btn = document.createElement('button');
            btn.className = 'btn-secondary px-2.5 py-1 rounded font-mono text-[11px] flex items-center gap-1.5';
            btn.textContent = 'Use ' + mod.label + (mod.size ? ' (' + mod.size + ')' : '');
            btn.onclick = () => activateDiscoveredLocalModel(srv.kind, mod.id, srv.baseUrl);
            list.appendChild(btn);
          }
          card.appendChild(list);
        }
        box.appendChild(card);
      }
    }

    async function activateDiscoveredLocalModel(providerType, modelId, baseUrl) {
      try {
        const res = await fetch('/api/models/use-local', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ providerType, modelId, baseUrl })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          logOutput('Local model setup error: ' + (data.error || 'Failed'));
          return;
        }
        state.models = data.models;
        state.envStatus = data.envStatus;
        await confirmAndActivateModel(data.model.id);
      } catch (err) {
        logOutput('Failed to activate local model: ' + String(err));
      }
    }

    function renderProviderCards() {
      const grid = document.getElementById('provider-cards-grid');
      if (!grid) return;
      grid.innerHTML = '';

      const presets = [
        {
          id: 'gemini-4-hydrogen',
          title: 'Google Gemini',
          envHint: 'GEMINI_API_KEY',
          models: ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-3.1-flash-lite', 'gemini-4-carbon'],
          hasBaseUrl: false,
        },
        {
          id: 'claude-3-5-sonnet',
          title: 'Anthropic Claude',
          envHint: 'ANTHROPIC_API_KEY',
          models: ['claude-3-5-sonnet-20241022', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
          hasBaseUrl: false,
        },
        {
          id: 'nvidia-nim',
          title: 'NVIDIA NIM (Open API)',
          envHint: 'NVIDIA_API_KEY',
          models: state.nvidiaLiveModels.length
            ? state.nvidiaLiveModels
            : [
                'nvidia/nemotron-3.5-super-vl-120b-a12b',
                'nvidia/nemotron-3-ultra-550b-a55b',
                'nvidia/nemotron-3.5-lightning-30b-a3b',
                'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
                'nvidia/nemotron-3.5-bolt-e4b',
                'mistralai/mistral-large-4-1t-a52b',
                'moonshotai/kimi-k3.1-pro',
                'z-ai/glm-5.3-flash',
                'minimaxai/minimax-m3.1-flash',
                'bigcode/starcoder2-15b',
                'google/gemma-3-12b-it',
                'qwen/qwen3-coder-480b-a35b-instruct',
                'deepseek-ai/deepseek-v4-flash',
              ],
          hasBaseUrl: true,
        },
        {
          id: 'openai-default',
          title: 'OpenAI / Compatible API',
          envHint: 'OPENAI_API_KEY',
          models: ['gpt-4o-mini', 'gpt-4o', 'o3-mini'],
          hasBaseUrl: true,
        },
        {
          id: 'mock-default',
          title: 'Offline Rule Evaluator',
          envHint: '',
          models: ['mock-evaluator'],
          hasBaseUrl: false,
        },
      ];

      for (const p of presets) {
        const profile = state.models.find(m => m.id === p.id) || state.models.find(m => m.providerType === (p.id.startsWith('gemini') ? 'gemini' : p.id.startsWith('claude') ? 'claude' : (p.id.startsWith('openai') || p.id.startsWith('nvidia')) ? 'openai-compatible' : 'mock'));
        if (!profile) continue;
        const isActive = state.selectedModelId === profile.id;
        const testResult = state.modelTestStatus.get(profile.id);
        const envReady = profile.envKeyVar ? profile.envKeyConfigured : true;

        const card = document.createElement('div');
        card.className = 'border border-hairline rounded p-3 bg-panel space-y-2.5 flex flex-col justify-between ' + (isActive ? 'ring-1 ring-[var(--accent-line)]' : '');

        const top = document.createElement('div');
        top.className = 'space-y-2';

        const header = document.createElement('div');
        header.className = 'flex items-center justify-between gap-2';
        header.innerHTML = '<div class="font-medium text-main">' + escapeHtml(p.title) + '</div>' +
          '<span class="text-[10px] font-mono" style="color:' + (envReady ? 'var(--sev-ok)' : 'var(--sev-medium)') + '">' +
          (profile.envKeyVar ? (envReady ? escapeHtml(profile.envKeyVar) + ' Ready' : 'Set ' + escapeHtml(profile.envKeyVar) + ' in Secrets') : 'No Key Needed') +
          '</span>';
        top.appendChild(header);

        const modelSel = document.createElement('select');
        modelSel.className = 'input-field w-full px-2 py-1 font-mono text-[11px] rounded';
        const modelChoices = Array.from(new Set([profile.modelId, ...p.models]));
        for (const mid of modelChoices) {
          const opt = document.createElement('option');
          opt.value = mid;
          opt.textContent = mid;
          if (mid === profile.modelId) opt.selected = true;
          modelSel.appendChild(opt);
        }
        top.appendChild(modelSel);

        let urlInput = null;
        if (p.hasBaseUrl) {
          urlInput = document.createElement('input');
          urlInput.type = 'text';
          urlInput.value = profile.baseUrl || 'https://api.openai.com/v1';
          urlInput.placeholder = 'https://api.openai.com/v1';
          urlInput.className = 'input-field w-full px-2 py-1 font-mono text-[11px] rounded';
          top.appendChild(urlInput);
        }

        if (testResult) {
          const msg = document.createElement('div');
          msg.className = 'text-[11px]';
          msg.style.color = testResult.pending ? 'var(--text-secondary)' : (testResult.ok ? 'var(--sev-ok)' : 'var(--sev-critical)');
          msg.textContent = testResult.message;
          top.appendChild(msg);
        }

        const actions = document.createElement('div');
        actions.className = 'flex items-center justify-between gap-2 pt-1';

        const leftBtns = document.createElement('div');
        leftBtns.className = 'flex items-center gap-2';
        const testBtn = document.createElement('button');
        testBtn.className = 'text-[11px] text-sub hover:text-main';
        testBtn.textContent = 'Test';
        testBtn.onclick = async () => {
          await updateAndUseProviderCard(profile.id, modelSel.value, urlInput ? urlInput.value : undefined, false);
          await testModelConnection(profile.id);
        };
        const instBtn = document.createElement('button');
        instBtn.className = 'text-[11px] text-sub hover:text-main';
        instBtn.textContent = 'Instructions';
        instBtn.onclick = () => editAgentInSettings(profile);
        leftBtns.appendChild(testBtn);
        leftBtns.appendChild(instBtn);
        if (p.id === 'nvidia-nim') {
          const syncBtn = document.createElement('button');
          syncBtn.className = 'text-[11px] text-sub hover:text-main';
          syncBtn.textContent = 'Sync Live';
          syncBtn.title = 'Fetch live model IDs from integrate.api.nvidia.com/v1/models';
          syncBtn.onclick = () => syncNvidiaCatalog(syncBtn);
          leftBtns.appendChild(syncBtn);
        }

        const useBtn = document.createElement('button');
        const isPending = Boolean(testResult && testResult.pending);
        useBtn.disabled = isPending;
        useBtn.className = (isActive ? 'btn-secondary' : 'btn-primary') + ' px-2.5 py-1 text-[11px] font-medium rounded';
        useBtn.textContent = isPending ? 'Confirming...' : (isActive ? 'Active AI ✓' : 'Use This AI');
        useBtn.onclick = () => updateAndUseProviderCard(profile.id, modelSel.value, urlInput ? urlInput.value : undefined, true);

        actions.appendChild(leftBtns);
        actions.appendChild(useBtn);

        card.appendChild(top);
        card.appendChild(actions);
        grid.appendChild(card);
      }
    }

    async function syncNvidiaCatalog(btn) {
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Syncing...';
      }
      try {
        const res = await fetch('/api/models/nvidia-catalog');
        const data = await readJsonSafe(res);
        if (Array.isArray(data.models) && data.models.length > 0) {
          state.nvidiaLiveModels = data.models;
          state.modelTestStatus.set('nvidia-nim', {
            ok: Boolean(data.ok),
            pending: false,
            message: data.ok
              ? 'Synced ' + (data.liveCount || data.models.length) + ' live models from integrate.api.nvidia.com'
              : 'Offline fallback: loaded ' + data.models.length + ' curated NVIDIA models',
          });
          renderProviderCards();
        }
      } catch (err) {
        logOutput('NVIDIA catalog sync failed: ' + String(err));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Sync Live';
        }
      }
    }

    function renderSettingsAgents() {
      renderProviderCards();
      const container = document.getElementById('settings-agents-list');
      if (!container) return;
      container.innerHTML = '';
      for (const m of state.models) {
        const isActive = m.id === state.selectedModelId;
        const row = document.createElement('div');
        row.className = 'p-2 flex items-center justify-between gap-2 text-[11px]';
        row.innerHTML = \`
          <div class="min-w-0">
            <div class="font-medium text-main truncate">\${escapeHtml(m.name)} \${isActive ? '<span style="color: var(--sev-ok)">(Active)</span>' : ''}</div>
            <div class="font-mono text-sub truncate">\${escapeHtml(m.providerType)} · \${escapeHtml(m.modelId)}\${m.systemInstructions ? ' · custom instructions' : ''}</div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button class="use-agent-btn text-main hover:underline">Use</button>
            <button class="edit-agent-btn text-sub hover:text-main">Edit</button>
            \${!m.builtIn ? '<button class="del-agent-btn text-sub hover-error">Remove</button>' : ''}
          </div>
        \`;
        row.querySelector('.use-agent-btn').onclick = () => confirmAndActivateModel(m.id);
        row.querySelector('.edit-agent-btn').onclick = () => editAgentInSettings(m);
        const delBtn = row.querySelector('.del-agent-btn');
        if (delBtn) delBtn.onclick = () => deleteCustomModel(m.id);
        container.appendChild(row);
      }
    }

    function renderShortcutsTable() {
      const box = document.getElementById('shortcuts-table');
      box.innerHTML = '';
      for (const [key, label] of Object.entries(SHORTCUT_LABELS)) {
        const combo = state.prefs.shortcuts[key] || DEFAULT_SHORTCUTS[key];
        const isRec = state.recordingShortcutKey === key;
        const row = document.createElement('div');
        row.className = 'px-3 py-2 flex items-center justify-between gap-4 bg-canvas';
        row.innerHTML = \`
          <span class="text-main">\${escapeHtml(label)}</span>
          <button class="rebind-btn px-2.5 py-1 text-[11px] font-mono border border-hairline rounded \${isRec ? 'btn-primary' : 'btn-secondary'}">
            \${isRec ? 'Press keys...' : escapeHtml(combo.replace('Mod', 'Ctrl/Cmd'))}
          </button>
        \`;
        row.querySelector('.rebind-btn').onclick = () => {
          state.recordingShortcutKey = key;
          renderShortcutsTable();
        };
        box.appendChild(row);
      }
    }

    function resetShortcuts() {
      state.prefs.shortcuts = { ...DEFAULT_SHORTCUTS };
      state.recordingShortcutKey = null;
      savePrefs();
      renderShortcutsTable();
    }

    function eventToShortcutString(e) {
      if (['Control', 'Meta', 'Shift', 'Alt'].includes(e.key)) return null;
      const parts = [];
      if (e.ctrlKey || e.metaKey) parts.push('Mod');
      if (e.shiftKey) parts.push('Shift');
      if (e.altKey) parts.push('Alt');
      let k = e.key;
      if (k === '+') k = '=';
      if (k.length === 1) k = k.toUpperCase();
      parts.push(k);
      return parts.join('+');
    }

    function executeShortcutAction(action) {
      if (action === 'saveFile') saveActiveFile();
      else if (action === 'quickOpen') openPalette(false);
      else if (action === 'commandPalette') openPalette(true);
      else if (action === 'goToLine') runEditorCommand('editor.action.gotoLine');
      else if (action === 'buildTarget') buildActiveTarget();
      else if (action === 'runTarget') runActiveTarget();
      else if (action === 'runReview') runWorkspaceReview();
      else if (action === 'toggleTerminal' || action === 'toggleBottomPanel') {
        const hidden = document.getElementById('output-drawer').classList.contains('hidden');
        if (hidden) openTerminalTab();
        else toggleOutputDrawer(false);
      }
      else if (action === 'toggleSidebar') toggleSidebarPanel();
      else if (action === 'toggleGit') setSidebarView('git');
      else if (action === 'toggleProblems') toggleProblemsPanel();
      else if (action === 'toggleWordWrap') toggleWordWrapShortcut();
      else if (action === 'openSettings') openSettingsModal('general');
      else if (action === 'fontSizeUp') adjustFontSize(1);
      else if (action === 'fontSizeDown') adjustFontSize(-1);
      else if (action === 'fontSizeReset') adjustFontSize(0);
    }

    // Quick Open & Command Palette (Ctrl+P / Ctrl+Shift+P)
    function collectAllWorkspaceFiles(nodes, acc = []) {
      for (const n of nodes) {
        if (n.type === 'file') acc.push(n.path);
        else if (n.children) collectAllWorkspaceFiles(n.children, acc);
      }
      return acc;
    }

    function openPalette(commandMode = false) {
      const modal = document.getElementById('palette-modal');
      const input = document.getElementById('palette-input');
      modal.classList.remove('hidden');
      input.value = commandMode ? '>' : '';
      renderPaletteResults();
      input.focus();
    }

    function closePalette() {
      document.getElementById('palette-modal').classList.add('hidden');
    }

    function renderPaletteResults() {
      const val = document.getElementById('palette-input').value;
      const list = document.getElementById('palette-results');
      list.innerHTML = '';

      if (val.startsWith('>')) {
        const q = val.slice(1).trim().toLowerCase();
        const commands = [
          { label: 'View: Open Source Control (Git)', run: () => setSidebarView('git') },
          { label: 'View: Toggle Left Sidebar (Ctrl+B)', run: () => toggleSidebarPanel() },
          { label: 'View: Toggle Review / Problems Panel (Ctrl+Shift+M)', run: () => toggleProblemsPanel() },
          { label: 'View: Toggle Integrated Terminal (Ctrl+\`)', run: () => executeShortcutAction('toggleTerminal') },
          { label: 'View: Toggle Word Wrap (Alt+Z)', run: () => toggleWordWrapShortcut() },
          { label: 'Go: Go to Line... (Ctrl+G)', run: () => runEditorCommand('editor.action.gotoLine') },
          { label: 'Go: Go to Symbol in Editor', run: () => runEditorCommand('editor.action.quickOutline') },
          { label: 'Git: Refresh Status', run: () => refreshGitStatus() },
          { label: 'Git: Pull', run: () => gitAction('/api/git/pull') },
          { label: 'Git: Push', run: () => gitAction('/api/git/push') },
          { label: 'Build Active Target (CMake)', run: () => buildActiveTarget() },
          { label: 'Run Active Target', run: () => runActiveTarget() },
          { label: 'Run Workspace Review', run: () => runWorkspaceReview() },
          { label: 'Evaluate Current File Now (Live Review)', run: () => runLiveReviewNow() },
          { label: 'Open / Create Workspace instructions.md', run: () => openOrCreateInstructionsMd() },
          { label: 'New C++ (CMake), Python, or React Project', run: () => openFolderModal('scaffold') },
          { label: 'Toggle Light / Dark Theme', run: () => setUiTheme(state.prefs.theme === 'dark' ? 'light' : 'dark') },
          { label: 'Open Settings', run: () => openSettingsModal('general') },
          { label: 'Configure AI Agents / NVIDIA NIM / Ollama', run: () => openSettingsModal('agents') },
          { label: 'Increase Editor Font Size', run: () => adjustFontSize(1) },
          { label: 'Decrease Editor Font Size', run: () => adjustFontSize(-1) },
        ].filter(c => !q || c.label.toLowerCase().includes(q));

        for (const cmd of commands) {
          const btn = document.createElement('button');
          btn.className = 'w-full text-left px-3 py-2 hover-item text-main';
          btn.textContent = cmd.label;
          btn.onclick = () => { closePalette(); cmd.run(); };
          list.appendChild(btn);
        }
        return;
      }

      const q = val.trim().toLowerCase();
      const files = collectAllWorkspaceFiles(state.tree).filter(f => !q || f.toLowerCase().includes(q)).slice(0, 30);
      for (const f of files) {
        const btn = document.createElement('button');
        btn.className = 'w-full text-left px-3 py-2 hover-item font-mono text-main';
        btn.textContent = f;
        btn.onclick = () => { closePalette(); openFile(f); };
        list.appendChild(btn);
      }
      if (files.length === 0) {
        list.innerHTML = '<div class="p-3 text-sub">No matching files. Prefix with &gt; for commands.</div>';
      }
    }

    document.getElementById('palette-input').addEventListener('input', renderPaletteResults);
    document.getElementById('palette-input').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePalette();
      else if (e.key === 'Enter') {
        const first = document.getElementById('palette-results').querySelector('button');
        if (first) first.click();
      }
    });

    async function openOrCreateInstructionsMd() {
      const target = 'instructions.md';
      const exists = collectAllWorkspaceFiles(state.tree).includes(target);
      if (!exists) {
        const template = '# Project Instructions\\n\\n- Document repository conventions and review criteria here.\\n- avoid: \`eval(\` -> \`JSON.parse(\` - Avoid dynamic code evaluation\\n';
        if (state.mode === 'workspace') {
          try {
            const res = await fetch('/api/fs/file', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ root: state.rootName, path: target, content: template })
            });
            const data = await readJsonSafe(res);
            if (!res.ok) {
              const msg = data.error || ('Failed to create instructions.md (HTTP ' + res.status + ')');
              logOutput(msg);
              showToast(msg, 'error');
              return;
            }
            await refreshTree();
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            logOutput('Failed to create instructions.md: ' + msg);
            showToast(msg, 'error');
            return;
          }
        } else {
          state.localFiles.set(target, template);
          rebuildLocalTree();
          renderTree();
        }
      }
      await openFile(target);
    }

    // Language & IntelliSense
    function getMonacoLanguage(filePath) {
      if (!filePath) return 'plaintext';
      const ext = filePath.split('.').pop().toLowerCase();
      const map = {
        py: 'python', js: 'javascript', jsx: 'javascript',
        ts: 'typescript', tsx: 'typescript',
        cpp: 'cpp', cc: 'cpp', cxx: 'cpp', c: 'c', h: 'cpp', hpp: 'cpp',
        go: 'go', rs: 'rust', java: 'java', json: 'json', md: 'markdown',
        html: 'html', css: 'css', sql: 'sql', sh: 'shell', yml: 'yaml', yaml: 'yaml',
        txt: 'plaintext', cmake: 'plaintext'
      };
      return map[ext] || 'plaintext';
    }

    function getActiveTab() {
      return state.openTabs.find(t => t.path === state.activeFile) || null;
    }

    function isExtEnabled(id) {
      return Boolean(state.extensions.find(e => e.id === id && e.enabled));
    }

    async function refreshWorkspaceSymbols() {
      if (state.mode === 'workspace') {
        try {
          const res = await fetch('/api/fs/symbols?root=' + encodeURIComponent(state.rootName));
          const data = await readJsonSafe(res);
          if (res.ok) state.workspaceSymbols = data.symbols || [];
        } catch {}
      } else {
        const syms = [];
        for (const [rel, content] of state.localFiles.entries()) {
          const lines = content.split(/\\r?\\n/);
          lines.forEach((line, idx) => {
            const pyFn = line.match(/^\\s*(?:async\\s+)?def\\s+([a-zA-Z_][a-zA-Z0-9_]*)\\s*\\(([^)]*)\\)/);
            if (pyFn) syms.push({ name: pyFn[1], kind: 'function', file: rel, line: idx + 1, detail: 'def ' + pyFn[1] + '(' + pyFn[2] + ')' });
            const jsFn = line.match(/^\\s*(?:export\\s+)?(?:async\\s+)?function\\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\\s*\\(([^)]*)\\)/);
            if (jsFn) syms.push({ name: jsFn[1], kind: 'function', file: rel, line: idx + 1, detail: 'function ' + jsFn[1] + '(' + jsFn[2] + ')' });
          });
        }
        state.workspaceSymbols = syms;
      }
    }

    function registerIntelliSenseProviders(monaco) {
      if (monaco.languages.typescript) {
        const compilerOpts = {
          target: monaco.languages.typescript.ScriptTarget.ES2022,
          allowNonTsExtensions: true,
          moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
          module: monaco.languages.typescript.ModuleKind.ESNext,
          allowJs: true,
          checkJs: false,
          strict: false,
          noImplicitAny: false,
          allowSyntheticDefaultImports: true,
          esModuleInterop: true,
          jsx: monaco.languages.typescript.JsxEmit.React,
        };
        monaco.languages.typescript.typescriptDefaults.setCompilerOptions(compilerOpts);
        monaco.languages.typescript.javascriptDefaults.setCompilerOptions(compilerOpts);
        monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
          noSemanticValidation: true,
          noSyntaxValidation: false,
        });
        monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
          noSemanticValidation: false,
          noSyntaxValidation: false,
          diagnosticCodesToIgnore: [2307, 2792, 7016, 1259],
        });
        const reactAmbient = "declare module 'react' { export function useState<T>(v: T): [T, (next: T | ((prev: T) => T)) => void]; export function useEffect(fn: () => void | (() => void), deps?: any[]): void; export default any; } declare module 'react-dom/client' { export function createRoot(el: any): { render(el: any): void }; }";
        monaco.languages.typescript.typescriptDefaults.addExtraLib(reactAmbient, 'file:///node_modules/@types/react/index.d.ts');
        monaco.languages.typescript.javascriptDefaults.addExtraLib(reactAmbient, 'file:///node_modules/@types/react/index.d.ts');
      }

      const PY_COMPLETIONS = [
        { label: 'def', insertText: 'def \${1:name}(\${2:args}):\\n    \${3:pass}', detail: 'Function definition', isSnippet: true, kind: monaco.languages.CompletionItemKind.Snippet },
        { label: 'class', insertText: 'class \${1:Name}:\\n    def __init__(self\${2:, args}):\\n        \${3:pass}', detail: 'Class definition', isSnippet: true, kind: monaco.languages.CompletionItemKind.Snippet },
        { label: 'with open', insertText: "with open(\${1:path}, '\${2:r}', encoding='utf-8') as \${3:f}:\\n    \${4:content = f.read()}", detail: 'Safe file context manager', isSnippet: true, kind: monaco.languages.CompletionItemKind.Snippet },
        { label: 'try/except', insertText: 'try:\\n    \${1:pass}\\nexcept Exception as \${2:err}:\\n    \${3:raise}', detail: 'Typed exception handling', isSnippet: true, kind: monaco.languages.CompletionItemKind.Snippet },
        { label: 'ifmain', insertText: 'if __name__ == "__main__":\\n    \${1:main()}', detail: 'Entrypoint guard', isSnippet: true, kind: monaco.languages.CompletionItemKind.Snippet },
      ];
      ['os', 'sys', 'json', 're', 'pathlib', 'typing', 'dataclasses', 'asyncio', 'logging', 'sqlite3', 'len', 'range', 'enumerate', 'zip', 'isinstance', 'sorted', 'dict', 'list', 'set'].forEach((kw) => {
        PY_COMPLETIONS.push({ label: kw, insertText: kw, detail: 'Python builtin / stdlib', isSnippet: false, kind: monaco.languages.CompletionItemKind.Module });
      });

      const CPP_COMPLETIONS = [
        { label: 'std::unique_ptr', insertText: 'std::unique_ptr<\${1:T}> \${2:ptr} = std::make_unique<\${1:T}>(\${3});', detail: 'RAII smart pointer', isSnippet: true, kind: monaco.languages.CompletionItemKind.Snippet },
        { label: 'std::vector', insertText: 'std::vector<\${1:int}> \${2:items};', detail: 'RAII vector container', isSnippet: true, kind: monaco.languages.CompletionItemKind.Snippet },
        { label: 'std::string', insertText: 'std::string \${1:name};', detail: 'Safe C++ string', isSnippet: true, kind: monaco.languages.CompletionItemKind.Class },
        { label: '#include <memory>', insertText: '#include <memory>', detail: 'Smart pointers header', isSnippet: false, kind: monaco.languages.CompletionItemKind.Keyword },
        { label: '#include <vector>', insertText: '#include <vector>', detail: 'Vector container header', isSnippet: false, kind: monaco.languages.CompletionItemKind.Keyword },
        { label: 'nullptr', insertText: 'nullptr', detail: 'Type-safe null pointer literal', isSnippet: false, kind: monaco.languages.CompletionItemKind.Keyword },
      ];

      const HOVER_DOCS = {
        malloc: 'Allocates raw heap memory. Pair with free() on all paths, or prefer std::unique_ptr / std::vector.',
        free: 'Deallocates memory from malloc/calloc/realloc. Reset pointer to nullptr afterwards.',
        strcpy: 'Unbounded string copy. Prefer strncpy, snprintf, or std::string.',
        sprintf: 'Unbounded formatting. Prefer snprintf or std::format.',
        eval: 'Executes arbitrary strings as code. Replace with JSON.parse or explicit dispatch.',
        except: 'Avoid bare except: clauses; catch specific exceptions (e.g. except Exception as err:).',
      };

      const langs = ['python', 'cpp', 'c', 'javascript', 'typescript', 'go', 'rust', 'java', 'sql', 'shell'];
      for (const lang of langs) {
        monaco.languages.registerCompletionItemProvider(lang, {
          triggerCharacters: ['.', ':', '<'],
          provideCompletionItems(model, position) {
            if (!isExtEnabled('veriq.intellisense-pro')) return { suggestions: [] };
            const word = model.getWordUntilPosition(position);
            const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
            const suggestions = [];
            if (lang === 'python') {
              for (const item of PY_COMPLETIONS) {
                suggestions.push({ label: item.label, kind: item.kind, detail: item.detail, insertText: item.insertText, insertTextRules: item.isSnippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined, range });
              }
            } else if (lang === 'cpp' || lang === 'c') {
              for (const item of CPP_COMPLETIONS) {
                suggestions.push({ label: item.label, kind: item.kind, detail: item.detail, insertText: item.insertText, insertTextRules: item.isSnippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined, range });
              }
            }
            for (const sym of state.workspaceSymbols) {
              suggestions.push({
                label: sym.name,
                kind: sym.kind === 'class' ? monaco.languages.CompletionItemKind.Class : sym.kind === 'function' ? monaco.languages.CompletionItemKind.Function : monaco.languages.CompletionItemKind.Variable,
                detail: sym.detail + ' (' + sym.file + ':' + sym.line + ')',
                insertText: sym.name,
                range,
              });
            }
            return { suggestions };
          }
        });

        monaco.languages.registerHoverProvider(lang, {
          provideHover(model, position) {
            if (!isExtEnabled('veriq.intellisense-pro')) return null;
            const word = model.getWordAtPosition(position);
            if (!word) return null;
            const doc = HOVER_DOCS[word.word];
            const sym = state.workspaceSymbols.find(s => s.name === word.word);
            const contents = [];
            if (sym) {
              contents.push({ value: '\`\`\`' + lang + '\\n' + sym.detail + '\\n\`\`\`' });
              contents.push({ value: 'Defined in \`' + sym.file + ':' + sym.line + '\`' });
            }
            if (doc) contents.push({ value: doc });
            if (contents.length === 0) return null;
            return { range: new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn), contents };
          }
        });

        monaco.languages.registerDefinitionProvider(lang, {
          provideDefinition(model, position) {
            if (!isExtEnabled('veriq.intellisense-pro')) return null;
            const word = model.getWordAtPosition(position);
            if (!word) return null;
            const sym = state.workspaceSymbols.find(s => s.name === word.word);
            if (!sym) return null;
            const targetTab = state.openTabs.find(t => t.path === sym.file);
            if (targetTab && targetTab.model) {
              return { uri: targetTab.model.uri, range: new monaco.Range(sym.line, 1, sym.line, 1) };
            }
            setTimeout(() => openFile(sym.file, sym.line), 0);
            return null;
          }
        });

        monaco.languages.registerDocumentSymbolProvider(lang, {
          provideDocumentSymbols(model) {
            if (!isExtEnabled('veriq.intellisense-pro')) return [];
            const lines = model.getValue().split(/\\r?\\n/);
            const out = [];
            lines.forEach((line, idx) => {
              const fnMatch = line.match(/^\\s*(?:async\\s+)?(?:def|function)\\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/);
              if (fnMatch) {
                out.push({ name: fnMatch[1], detail: 'function', kind: monaco.languages.SymbolKind.Function, range: new monaco.Range(idx + 1, 1, idx + 1, line.length + 1), selectionRange: new monaco.Range(idx + 1, 1, idx + 1, line.length + 1) });
              }
              const clsMatch = line.match(/^\\s*(?:export\\s+)?class\\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/);
              if (clsMatch) {
                out.push({ name: clsMatch[1], detail: 'class', kind: monaco.languages.SymbolKind.Class, range: new monaco.Range(idx + 1, 1, idx + 1, line.length + 1), selectionRange: new monaco.Range(idx + 1, 1, idx + 1, line.length + 1) });
              }
            });
            return out;
          }
        });
      }
    }

    function applyExtensionThemes(monaco) {
      for (const ext of state.extensions) {
        if (ext.enabled && ext.themeData) {
          try {
            monaco.editor.defineTheme(ext.themeData.id, {
              base: ext.themeData.base || 'vs-dark',
              inherit: true,
              rules: ext.themeData.rules || [],
              colors: ext.themeData.colors || {},
            });
          } catch {}
        }
      }
    }

    function initMonaco() {
      return new Promise((resolve) => {
        if (!window.require) { resolve(); return; }
        window.require.config({ paths: { vs: '/monaco/vs' } });
        window.require(['vs/editor/editor.main'], function (monaco) {
          state.monacoApi = monaco;
          monaco.editor.defineTheme('veriq-light', {
            base: 'vs',
            inherit: true,
            rules: [],
            colors: {
              'editor.background': '#ffffff',
              'editor.foreground': '#18181b',
              'editorLineNumber.foreground': '#9ca3af',
              'editorLineNumber.activeForeground': '#18181b',
              'editor.lineHighlightBackground': '#f4f6f8',
              'editorGutter.background': '#ffffff',
              'editorCursor.foreground': '#18181b',
              'editor.selectionBackground': '#e2e8f0',
            }
          });
          monaco.editor.defineTheme('veriq-dark', {
            base: 'vs-dark',
            inherit: true,
            rules: [],
            colors: {
              'editor.background': '#131519',
              'editor.foreground': '#e8eaef',
              'editorLineNumber.foreground': '#6c7385',
              'editorLineNumber.activeForeground': '#e8eaef',
              'editor.lineHighlightBackground': '#1b1e25',
              'editorGutter.background': '#131519',
              'editorCursor.foreground': '#e8eaef',
              'editor.selectionBackground': '#2e3340',
            }
          });
          applyExtensionThemes(monaco);

          const minimapEnabled = isExtEnabled('veriq.editor-minimap');
          const fs = Number(state.prefs.fontSize || 13);
          state.monacoEditor = monaco.editor.create(document.getElementById('monaco-container'), {
            value: '',
            language: 'plaintext',
            theme: state.prefs.theme === 'dark' ? 'veriq-dark' : 'veriq-light',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: fs,
            lineHeight: Math.round(fs * 1.65),
            automaticLayout: true,
            minimap: { enabled: minimapEnabled },
            wordWrap: state.prefs.wordWrap || minimapEnabled ? 'on' : 'off',
            tabSize: Number(state.prefs.tabSize || 2),
            scrollBeyondLastLine: false,
            renderLineHighlight: 'line',
            quickSuggestions: { other: true, comments: false, strings: true },
            suggestOnTriggerCharacters: true,
            parameterHints: { enabled: true },
            padding: { top: 10, bottom: 10 },
          });

          registerIntelliSenseProviders(monaco);

          state.monacoEditor.onDidChangeCursorPosition((e) => {
            document.getElementById('status-cursor').textContent = 'Ln ' + e.position.lineNumber + ', Col ' + e.position.column;
          });

          state.monacoEditor.onDidChangeModelContent(() => {
            if (state.suppressModelChange) return;
            const tab = getActiveTab();
            if (!tab) return;
            tab.content = tab.model ? tab.model.getValue() : state.monacoEditor.getValue();
            tab.dirty = tab.content !== tab.savedContent;
            if (state.mode === 'local') state.localFiles.set(tab.path, tab.content);
            state.liveSuggestionsByFile.set(tab.path, computeLiveSuggestions(tab.path, tab.content));
            renderTabs();
            renderTree();
            syncMonacoMarkers();
            renderFindings();
            updateStatusFooter();
            if (state.inspectorTab === 'preview') renderLivePreview();
          });

          monaco.languages.registerDocumentFormattingEditProvider('*', {
            provideDocumentFormattingEdits(model) {
              if (!isExtEnabled('veriq.prettier-lite')) return [];
              const text = model.getValue();
              const formatted = text
                .split(/\\r?\\n/)
                .map((line) => line.replace(/[ \\t]+$/g, ''))
                .join('\\n')
                .replace(/\\n*$/, '\\n');
              return [{ range: model.getFullModelRange(), text: formatted }];
            }
          });

          monaco.languages.registerCodeActionProvider('*', {
            provideCodeActions(model, range) {
              const tab = state.openTabs.find(t => t.model === model);
              if (!tab) return { actions: [], dispose() {} };
              const fileFindings = getAllActiveFindings().filter(
                (f) => f.file === tab.path && f.suggested_fix && f.scanner !== 'static-regex'
              );
              const actions = [];
              for (const f of fileFindings) {
                const startLine = Math.max(1, Number(f.line_start || 1));
                const endLine = Math.max(startLine, Number(f.line_end || startLine));
                if (range.startLineNumber <= endLine && range.endLineNumber >= startLine) {
                  const maxCol = model.getLineMaxColumn(Math.min(model.getLineCount(), endLine));
                  const extSource = f.extension_name || f.scanner || 'Veriq';
                  actions.push({
                    title: 'Fix (' + extSource + '): ' + f.title,
                    kind: 'quickfix',
                    isPreferred: true,
                    edit: {
                      edits: [{
                        resource: model.uri,
                        textEdit: {
                          range: new monaco.Range(startLine, 1, Math.min(model.getLineCount(), endLine), maxCol),
                          text: f.suggested_fix
                        }
                      }]
                    }
                  });
                }
              }
              return { actions, dispose() {} };
            }
          });

          state.monacoReady = true;
          resolve();
        });
      });
    }

    function syncMonacoMarkers() {
      if (!state.monacoReady || !state.monacoApi) return;
      const monaco = state.monacoApi;
      const all = getAllActiveFindings();

      for (const tab of state.openTabs) {
        if (!tab.model) continue;
        const lineCount = tab.model.getLineCount();
        const markers = all
          .filter(f => f.file === tab.path && !state.fixedFindings.has(getFindingKey(f)))
          .map(f => {
            const start = Math.max(1, Math.min(lineCount, Number(f.line_start || 1)));
            const end = Math.max(start, Math.min(lineCount, Number(f.line_end || start)));
            const sevMap = {
              critical: monaco.MarkerSeverity.Error,
              high: monaco.MarkerSeverity.Error,
              medium: monaco.MarkerSeverity.Warning,
              low: monaco.MarkerSeverity.Info,
              info: monaco.MarkerSeverity.Hint,
            };
            return {
              severity: sevMap[(f.severity || 'info').toLowerCase()] ?? monaco.MarkerSeverity.Info,
              startLineNumber: start,
              startColumn: 1,
              endLineNumber: end,
              endColumn: tab.model.getLineMaxColumn(end),
              message: f.title + '\\n' + f.explanation,
              source: f.scanner || 'veriq',
            };
          });
        monaco.editor.setModelMarkers(tab.model, 'veriq', markers);
      }
    }

    function computeLiveSuggestions(filePath, content) {
      if (!filePath) return [];
      const ext = filePath.split('.').pop().toLowerCase();
      const lines = content.split(/\\r?\\n/);
      const hits = [];

      lines.forEach((line, idx) => {
        const ln = idx + 1;
        const trimmed = line.trim();
        if (!trimmed) return;

        if (isExtEnabled('veriq.secret-shield')) {
          if (/(?:password|passwd|pwd|secret_key|api_key)\\s*=\\s*['"][^'"]{8,}['"]/i.test(line)) {
            hits.push({
              id: 'LIVE-' + filePath + '-' + ln + '-secret',
              file: filePath, line_start: ln, line_end: ln,
              category: 'security', severity: 'high', confidence: 'certain',
              title: 'Hardcoded secret or password literal',
              explanation: 'Store credentials in environment variables rather than source files.',
              suggested_fix: '', scanner: 'live-suggestion',
              extension_id: 'veriq.secret-shield', extension_name: 'Secret Shield'
            });
          }
        }

        if (ext === 'py' && !trimmed.startsWith('#') && isExtEnabled('veriq.python-essentials')) {
          if (/^except\\s*:\\s*(?:#.*)?$/.test(trimmed)) {
            hits.push({
              id: 'LIVE-' + filePath + '-' + ln + '-except',
              file: filePath, line_start: ln, line_end: ln,
              category: 'quality', severity: 'medium', confidence: 'high',
              title: 'Use specific exception type instead of bare except',
              explanation: 'Bare except catches SystemExit and KeyboardInterrupt.',
              suggested_fix: '    except Exception as err:', scanner: 'live-suggestion',
              extension_id: 'veriq.python-essentials', extension_name: 'Python Essentials'
            });
          }
          if (/^print\\(/.test(trimmed)) {
            hits.push({
              id: 'LIVE-' + filePath + '-' + ln + '-print',
              file: filePath, line_start: ln, line_end: ln,
              category: 'quality', severity: 'info', confidence: 'medium',
              title: 'Replace print() with structured logging',
              explanation: 'Prefer logging.info() for production diagnostics.',
              suggested_fix: line.replace('print(', 'logger.info('), scanner: 'live-suggestion',
              extension_id: 'veriq.python-essentials', extension_name: 'Python Essentials'
            });
          }
        }

        if (['js', 'jsx', 'ts', 'tsx'].includes(ext) && !trimmed.startsWith('//') && isExtEnabled('veriq.ts-strict')) {
          if (/\\bvar\\s+\\w+/.test(line)) {
            hits.push({
              id: 'LIVE-' + filePath + '-' + ln + '-var',
              file: filePath, line_start: ln, line_end: ln,
              category: 'quality', severity: 'low', confidence: 'high',
              title: "Prefer 'const' or 'let' instead of 'var'",
              explanation: 'Block-scoped variables prevent accidental hoisting bugs.',
              suggested_fix: line.replace(/\\bvar\\b/, 'const'), scanner: 'live-suggestion',
              extension_id: 'veriq.ts-strict', extension_name: 'JS / TS Strict Guard'
            });
          }
        }

        for (const extPkg of state.extensions) {
          if (!extPkg.enabled || !extPkg.rules) continue;
          for (const rule of extPkg.rules) {
            const matchExt = rule.extensions.includes('*') || rule.extensions.includes(ext);
            if (!matchExt) continue;
            try {
              const rx = new RegExp(rule.pattern, rule.flags || 'i');
              if (rx.test(line)) {
                hits.push({
                  id: 'LIVE-EXT-' + rule.id + '-' + filePath + '-' + ln,
                  file: filePath, line_start: ln, line_end: ln,
                  category: rule.category, severity: rule.severity, confidence: 'high',
                  title: rule.title, explanation: rule.explanation,
                  suggested_fix: rule.suggested_fix || '', scanner: 'extension',
                  extension_id: extPkg.id, extension_name: extPkg.name
                });
              }
            } catch {}
          }
        }
      });

      return hits;
    }

    function getFindingKey(f) {
      return (f.file || '') + '::' + String(f.line_start || 1) + '::' + (f.title || '');
    }

    function getAllActiveFindings() {
      const serverFindings = (state.report && state.report.findings) || [];
      const merged = [];
      const seenKeys = new Set();
      const dirtyFiles = new Set(state.openTabs.filter(t => t.dirty).map(t => t.path));

      for (const f of serverFindings) {
        if (dirtyFiles.has(f.file) && (f.scanner === 'static-suggestion' || f.scanner === 'static-regex' || f.scanner === 'extension')) continue;
        const key = f.file + '::' + f.line_start + '::' + f.title;
        if (!seenKeys.has(key)) { seenKeys.add(key); merged.push(f); }
      }

      for (const [filePath, hits] of state.liveSuggestionsByFile.entries()) {
        if (!dirtyFiles.has(filePath)) continue;
        for (const h of hits) {
          const key = h.file + '::' + h.line_start + '::' + h.title;
          if (!seenKeys.has(key)) { seenKeys.add(key); merged.push(h); }
        }
      }
      return merged;
    }

    // Git Source Control
    async function refreshGitStatus() {
      if (state.mode !== 'workspace') {
        state.gitStatus = null;
        renderGitSidebar();
        return;
      }
      try {
        const res = await fetch('/api/git/status?root=' + encodeURIComponent(state.rootName));
        if (res.ok) {
          state.gitStatus = await readJsonSafe(res);
          renderGitSidebar();
        }
      } catch {}
    }

    function renderGitSidebar() {
      const gs = state.gitStatus;
      const badge = document.getElementById('git-badge');
      const statusText = document.getElementById('status-git-text');
      const notRepo = document.getElementById('git-not-repo');
      const repoBody = document.getElementById('git-repo-body');
      const branchLabel = document.getElementById('git-branch-label');
      const syncLabel = document.getElementById('git-sync-label');
      const container = document.getElementById('git-changes-container');
      const emptyMsg = document.getElementById('git-empty-msg');

      const totalChanges = gs && gs.isRepo && Array.isArray(gs.changes) ? gs.changes.length : 0;
      if (badge) {
        badge.classList.toggle('hidden', totalChanges === 0);
        badge.textContent = totalChanges > 99 ? '99+' : String(totalChanges);
      }
      if (statusText) {
        if (!gs || !gs.isRepo) statusText.textContent = 'git';
        else statusText.textContent = (gs.branch || 'HEAD') + (totalChanges > 0 ? (' *' + totalChanges) : '');
      }

      if (!notRepo || !repoBody || !container) return;
      if (!gs || !gs.available) {
        notRepo.classList.remove('hidden');
        repoBody.classList.add('hidden');
        if (emptyMsg) emptyMsg.textContent = (gs && gs.error) || 'Git CLI not detected on PATH.';
        return;
      }
      if (!gs.isRepo) {
        notRepo.classList.remove('hidden');
        repoBody.classList.add('hidden');
        if (emptyMsg) emptyMsg.textContent = 'This folder is not currently tracked as a Git repository.';
        return;
      }

      notRepo.classList.add('hidden');
      repoBody.classList.remove('hidden');
      if (branchLabel) branchLabel.textContent = gs.branch || 'HEAD';
      if (syncLabel) {
        const syncParts = [];
        if (gs.ahead) syncParts.push('↑' + gs.ahead);
        if (gs.behind) syncParts.push('↓' + gs.behind);
        syncLabel.textContent = syncParts.join(' ');
      }

      container.innerHTML = '';
      const staged = (gs.changes || []).filter(c => c.staged);
      const unstaged = (gs.changes || []).filter(c => c.unstaged);

      if (staged.length === 0 && unstaged.length === 0) {
        container.innerHTML = '<div class="p-3 text-sub">Working tree clean — no pending changes.</div>';
        return;
      }

      const renderGroup = (title, items, isStaged) => {
        if (items.length === 0) return;
        const hdr = document.createElement('div');
        hdr.className = 'px-3 py-1.5 bg-canvas text-[10px] uppercase tracking-wider font-semibold text-sub flex items-center justify-between';
        const titleSpan = document.createElement('span');
        titleSpan.textContent = title + ' (' + items.length + ')';
        const bulkBtn = document.createElement('button');
        bulkBtn.className = 'hover:text-main font-mono';
        bulkBtn.title = isStaged ? 'Unstage All' : 'Stage All';
        bulkBtn.textContent = isStaged ? '-' : '+';
        bulkBtn.onclick = () => gitAction(isStaged ? '/api/git/unstage' : '/api/git/stage');
        hdr.appendChild(titleSpan);
        hdr.appendChild(bulkBtn);
        container.appendChild(hdr);

        for (const ch of items) {
          const row = document.createElement('div');
          row.className = 'group px-3 py-1.5 flex items-center justify-between gap-2 hover-item cursor-pointer';
          const code = isStaged ? ch.indexStatus : (ch.untracked ? 'U' : ch.workTreeStatus);
          const color = code === 'D' ? 'var(--sev-critical)' : code === 'A' || code === 'U' ? 'var(--sev-ok)' : 'var(--sev-medium)';

          const left = document.createElement('div');
          left.className = 'min-w-0 flex-1 font-mono text-[11px] text-main truncate';
          left.textContent = ch.path;
          left.title = ch.path + ' (click to view diff)';
          left.onclick = () => openGitDiff(ch.path, isStaged);

          const right = document.createElement('div');
          right.className = 'flex items-center gap-1.5 shrink-0';

          const btns = document.createElement('div');
          btns.className = 'hidden group-hover:flex items-center gap-1';
          if (isStaged) {
            const unstageBtn = document.createElement('button');
            unstageBtn.className = 'px-1 text-sub hover:text-main font-mono';
            unstageBtn.title = 'Unstage';
            unstageBtn.textContent = '-';
            unstageBtn.onclick = (e) => { e.stopPropagation(); gitAction('/api/git/unstage', { path: ch.path }); };
            btns.appendChild(unstageBtn);
          } else {
            const discardBtn = document.createElement('button');
            discardBtn.className = 'px-1 text-sub hover-error font-mono';
            discardBtn.title = 'Discard Changes';
            discardBtn.textContent = '↺';
            discardBtn.onclick = (e) => { e.stopPropagation(); gitAction('/api/git/discard', { path: ch.path }); };

            const stageBtn = document.createElement('button');
            stageBtn.className = 'px-1 text-sub hover:text-main font-mono';
            stageBtn.title = 'Stage';
            stageBtn.textContent = '+';
            stageBtn.onclick = (e) => { e.stopPropagation(); gitAction('/api/git/stage', { path: ch.path }); };
            btns.appendChild(discardBtn);
            btns.appendChild(stageBtn);
          }

          const badgeEl = document.createElement('span');
          badgeEl.className = 'font-mono text-[11px] font-semibold';
          badgeEl.style.color = color;
          badgeEl.textContent = code || 'M';

          right.appendChild(btns);
          right.appendChild(badgeEl);
          row.appendChild(left);
          row.appendChild(right);
          container.appendChild(row);
        }
      };

      renderGroup('Staged Changes', staged, true);
      renderGroup('Changes', unstaged, false);
    }

    async function gitAction(endpoint, payload = {}) {
      if (state.mode !== 'workspace') return;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ root: state.rootName, ...payload })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          showToast(data.error || 'Git action failed', 'error', 4000);
          return;
        }
        state.gitStatus = data;
        renderGitSidebar();
        await refreshTree();
        if (data.output) logOutput('Git: ' + data.output.trim());
      } catch (err) {
        showToast(String(err), 'error', 4000);
      }
    }

    async function gitCommitUi() {
      const inp = document.getElementById('git-commit-msg');
      const msg = inp ? inp.value.trim() : '';
      if (!msg) { showToast('Enter a commit message first.', 'error', 2500); return; }
      await gitAction('/api/git/commit', { message: msg });
      if (inp) inp.value = '';
    }

    const gitCommitInput = document.getElementById('git-commit-msg');
    if (gitCommitInput) {
      gitCommitInput.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          gitCommitUi();
        }
      });
    }

    async function openGitDiff(filePath, staged = false) {
      if (state.mode !== 'workspace' || !filePath) return;
      state.pendingDiffFile = filePath;
      document.getElementById('git-diff-title').textContent = (staged ? '[Staged] ' : '') + filePath;
      const body = document.getElementById('git-diff-body');
      body.textContent = 'Loading diff...';
      document.getElementById('git-diff-modal').classList.remove('hidden');
      try {
        const res = await fetch('/api/git/diff?root=' + encodeURIComponent(state.rootName) + '&path=' + encodeURIComponent(filePath) + '&staged=' + (staged ? '1' : '0'));
        const data = await readJsonSafe(res);
        if (!res.ok) {
          body.textContent = data.error || 'Failed to load diff';
          return;
        }
        body.innerHTML = '';
        const lines = String(data.diff || '').split(/\\r?\\n/);
        for (const ln of lines) {
          const div = document.createElement('div');
          div.textContent = ln || ' ';
          if (ln.startsWith('+') && !ln.startsWith('+++')) div.style.color = 'var(--sev-ok)';
          else if (ln.startsWith('-') && !ln.startsWith('---')) div.style.color = 'var(--sev-critical)';
          else if (ln.startsWith('@@')) div.style.color = 'var(--sev-medium)';
          body.appendChild(div);
        }
      } catch (err) {
        body.textContent = String(err);
      }
    }

    function closeGitDiffModal() {
      document.getElementById('git-diff-modal').classList.add('hidden');
    }

    // Sidebar Switching
    function setSidebarView(view) {
      state.sidebarView = view;
      const sb = document.getElementById('left-sidebar');
      const rs = document.getElementById('resizer-left');
      sb.classList.remove('hidden');
      rs.classList.remove('hidden');

      const views = ['explorer', 'search', 'git', 'build', 'agents', 'extensions'];
      for (const v of views) {
        const el = document.getElementById('sidebar-' + v);
        if (el) el.classList.toggle('hidden', v !== view);
        const btn = document.getElementById('act-' + v);
        if (btn) {
          btn.className = v === view
            ? 'relative w-8 h-8 flex items-center justify-center rounded text-main bg-active-item transition-colors'
            : 'relative w-8 h-8 flex items-center justify-center rounded text-sub hover-item transition-colors';
        }
      }
      if (view === 'search') setTimeout(() => document.getElementById('search-input').focus(), 20);
      else if (view === 'git') refreshGitStatus();
      else if (view === 'build') refreshBuildTargets();
      else if (view === 'agents') renderModelsList();
      else if (view === 'extensions') {
        renderExtensionsList();
        if (state.extTab === 'marketplace' && state.marketplaceResults.length === 0) searchOpenVsx('python');
      }
      if (state.monacoEditor) setTimeout(() => state.monacoEditor.layout(), 20);
    }

    let sessionSyncTimer = null;
    function syncSessionToServer(immediate = false) {
      if (state.mode !== 'workspace') return;
      const send = () => {
        fetch('/api/session', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            activeRoot: state.rootName,
            openTabs: state.openTabs.map(t => t.path),
            activeFile: state.activeFile,
            selectedModelId: state.selectedModelId,
          })
        }).catch(() => {});
      };
      if (immediate) {
        clearTimeout(sessionSyncTimer);
        send();
      } else {
        clearTimeout(sessionSyncTimer);
        sessionSyncTimer = setTimeout(send, 120);
      }
    }

    function resetReportForPendingReview(label) {
      state.reviewError = null;
      state.fixedFindings.clear();
      state.fixErrors.clear();
      state.liveSuggestionsByFile.clear();
      state.report = {
        repo_path: label,
        scanned_files_count: 0,
        total_estimated_tokens: 0,
        duration_seconds: 0,
        triage: {
          risk_level: 'low',
          reason: 'Scanning ' + label + '...',
          plain_english_summary: 'Loading files and running initial review for ' + label + '...',
          cohorts: [],
        },
        findings: [],
      };
      syncMonacoMarkers();
      renderFindings();
      renderSummary();
    }

    // Workspace & File Loading
    async function loadWorkspaceTree(folderKey, openFirst = true, options = {}) {
      state.mode = 'workspace';
      state.rootName = folderKey;
      state.displayRootName = folderKey.split(/[\\/]/).filter(Boolean).pop() || folderKey;
      state.localRootHandle = null;
      state.localHandles.clear();
      state.localFiles.clear();
      try { localStorage.removeItem('veriq.localSession.v1'); } catch {}

      if (!options.preserveReport) {
        resetReportForPendingReview(state.displayRootName);
      }

      const activateFlag = options.skipActivate ? '0' : '1';
      const res = await fetch('/api/fs/tree?root=' + encodeURIComponent(folderKey) + '&activate=' + activateFlag);
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Failed to load folder');

      for (const tab of state.openTabs) if (tab.model) tab.model.dispose();
      state.rootName = data.root || folderKey;
      state.displayRootName = data.displayName || state.rootName.split(/[\\/]/).filter(Boolean).pop() || state.rootName;
      state.tree = data.tree || [];
      state.expandedFolders.clear();
      state.openTabs = [];
      state.activeFile = null;
      state.liveSuggestionsByFile.clear();

      if (options.preserveReport && data.cachedReport) {
        state.report = data.cachedReport;
        state.reviewError = data.cachedReport.llm_error || null;
      }

      document.getElementById('explorer-title').textContent = state.displayRootName;
      const bFolder = document.getElementById('breadcrumb-folder');
      bFolder.textContent = state.displayRootName;
      bFolder.title = state.rootName;

      await Promise.all([refreshWorkspaceSymbols(), refreshBuildTargets(), refreshTerminalPrompt(), refreshGitStatus()]);
      renderTree();
      renderTabs();

      const allPaths = collectAllWorkspaceFiles(state.tree);
      const restoreList = Array.isArray(options.restoreTabs) ? options.restoreTabs.filter(p => allPaths.includes(p)) : [];
      if (restoreList.length > 0) {
        for (const fp of restoreList) {
          await openFile(fp, null, true);
        }
        const targetActive = (options.restoreActiveFile && restoreList.includes(options.restoreActiveFile))
          ? options.restoreActiveFile
          : restoreList[0];
        await openFile(targetActive, null, true);
      } else if (openFirst) {
        const first = findFirstFile(state.tree);
        if (first) await openFile(first, null, true);
        else renderEditorView();
      } else {
        renderEditorView();
      }

      syncSessionToServer(true);
      if (options.preserveReport) {
        syncMonacoMarkers();
        renderFindings();
        renderSummary();
        renderTree();
      }
      if (state.inspectorTab === 'preview') renderLivePreview();
      return { hasCachedReport: Boolean(data.cachedReport) };
    }

    function findFirstFile(nodes) {
      for (const node of nodes) {
        if (node.type === 'file') return node.path;
        if (node.children) {
          const nested = findFirstFile(node.children);
          if (nested) return nested;
        }
      }
      return null;
    }

    async function refreshTree() {
      if (state.mode === 'workspace') {
        const res = await fetch('/api/fs/tree?root=' + encodeURIComponent(state.rootName));
        const data = await readJsonSafe(res);
        if (res.ok) {
          state.tree = data.tree || [];
          await refreshWorkspaceSymbols();
          renderTree();
        }
      } else {
        rebuildLocalTree();
        await refreshWorkspaceSymbols();
        renderTree();
      }
    }

    function rebuildLocalTree() {
      const rootNodes = [];
      const folderMap = new Map();
      const sortedPaths = Array.from(state.localFiles.keys()).sort();

      for (const relPath of sortedPaths) {
        const parts = relPath.split('/');
        let currentList = rootNodes;
        let currentPrefix = '';

        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          currentPrefix = currentPrefix ? currentPrefix + '/' + part : part;
          if (i === parts.length - 1) {
            currentList.push({ name: part, path: relPath, type: 'file' });
          } else {
            let folder = folderMap.get(currentPrefix);
            if (!folder) {
              folder = { name: part, path: currentPrefix, type: 'folder', children: [] };
              folderMap.set(currentPrefix, folder);
              currentList.push(folder);
            }
            currentList = folder.children;
          }
        }
      }
      const sortTree = (nodes) => {
        nodes.sort((a, b) => (a.type !== b.type ? (a.type === 'folder' ? -1 : 1) : a.name.localeCompare(b.name)));
        for (const n of nodes) if (n.children) sortTree(n.children);
      };
      sortTree(rootNodes);
      state.tree = rootNodes;
    }

    async function openFile(filePath, focusLine = null, skipSessionSync = false) {
      let tab = state.openTabs.find(t => t.path === filePath);
      if (!tab) {
        let content = '';
        if (state.mode === 'workspace') {
          try {
            const res = await fetch('/api/fs/file?root=' + encodeURIComponent(state.rootName) + '&path=' + encodeURIComponent(filePath));
            const data = await readJsonSafe(res);
            if (!res.ok) {
              const msg = 'Could not open ' + filePath + ': ' + (data.error || 'Not found');
              logOutput(msg);
              showToast(msg, 'error');
              return;
            }
            content = data.content ?? '';
          } catch (err) {
            const msg = 'Could not open ' + filePath + ': ' + (err instanceof Error ? err.message : String(err));
            logOutput(msg);
            showToast(msg, 'error');
            return;
          }
        } else {
          content = state.localFiles.get(filePath) ?? '';
        }
        const lang = getMonacoLanguage(filePath);
        let model = null;
        if (state.monacoReady && state.monacoApi) {
          const uri = state.monacoApi.Uri.parse('file:///' + filePath.replace(/^\\/+/, ''));
          const existingModel = state.monacoApi.editor.getModel(uri);
          if (existingModel) existingModel.dispose();
          model = state.monacoApi.editor.createModel(content, lang, uri);
        }
        tab = { path: filePath, content, savedContent: content, dirty: false, model };
        state.openTabs.push(tab);
      }

      state.activeFile = filePath;
      const parentParts = filePath.split('/');
      for (let i = 1; i < parentParts.length; i++) {
        state.expandedFolders.add(parentParts.slice(0, i).join('/'));
      }
      renderTree();
      renderTabs();
      renderEditorView();
      syncMonacoMarkers();

      if (!skipSessionSync) syncSessionToServer();

      if (focusLine && state.monacoEditor) {
        state.monacoEditor.revealLineInCenter(focusLine);
        state.monacoEditor.setPosition({ lineNumber: focusLine, column: 1 });
        state.monacoEditor.focus();
      }
      if (state.scopeFilter === 'file') renderFindings();
      if (state.inspectorTab === 'preview') renderLivePreview();
    }

    function closeTab(filePath, event) {
      if (event) event.stopPropagation();
      const idx = state.openTabs.findIndex(t => t.path === filePath);
      if (idx === -1) return;
      const [removed] = state.openTabs.splice(idx, 1);
      if (removed.model) removed.model.dispose();
      if (state.activeFile === filePath) {
        const next = state.openTabs[idx] || state.openTabs[idx - 1] || null;
        state.activeFile = next ? next.path : null;
      }
      renderTree();
      renderTabs();
      renderEditorView();
      syncSessionToServer();
      if (state.scopeFilter === 'file') renderFindings();
    }

    function renderEditorView() {
      const tab = getActiveTab();
      const monacoEl = document.getElementById('monaco-container');
      const emptyEl = document.getElementById('editor-empty');

      if (!tab) {
        monacoEl.classList.add('hidden');
        emptyEl.classList.remove('hidden');
        updateStatusFooter();
        return;
      }
      monacoEl.classList.remove('hidden');
      emptyEl.classList.add('hidden');

      if (state.monacoReady && state.monacoEditor && tab.model) {
        state.suppressModelChange = true;
        if (state.monacoEditor.getModel() !== tab.model) state.monacoEditor.setModel(tab.model);
        state.suppressModelChange = false;
        state.monacoEditor.layout();
      }
      updateStatusFooter();
    }

    function formatActiveFile() {
      if (state.monacoEditor) {
        state.monacoEditor.getAction('editor.action.formatDocument')?.run();
        logOutput('Formatted ' + (state.activeFile || 'document'));
      }
    }

    async function saveActiveFile(runReviewAfter = true) {
      const tab = getActiveTab();
      if (!tab || state.savingInFlight) return false;
      state.savingInFlight = true;

      try {
        const saveRes = await persistTabToDisk(tab);
        if (!saveRes.ok) {
          const msg = 'Save failed: ' + (saveRes.error || 'Unknown error');
          logOutput(msg);
          showToast(msg, 'error');
          return false;
        }

        await refreshWorkspaceSymbols();
        if (tab.path === 'CMakeLists.txt' || tab.path === 'veriq.targets.json') {
          await refreshBuildTargets();
        }
        renderTabs();
        renderTree();
        refreshGitStatus();
        updateStatusFooter();
        logOutput('Saved ' + tab.path);
        if (state.inspectorTab === 'preview') renderLivePreview();
      } catch (err) {
        const msg = 'Save failed: ' + (err instanceof Error ? err.message : String(err));
        logOutput(msg);
        showToast(msg, 'error');
        return false;
      } finally {
        state.savingInFlight = false;
      }

      if (runReviewAfter) {
        await runWorkspaceReview();
      }
      return true;
    }

    async function flushDirtyTabsToDisk() {
      const dirtyTabs = state.openTabs.filter(t => t.dirty);
      if (dirtyTabs.length === 0) return true;
      for (const tab of dirtyTabs) {
        try {
          const res = await persistTabToDisk(tab);
          if (!res.ok) {
            showToast('Could not save ' + tab.path + ': ' + (res.error || 'Write failed'), 'error');
            return false;
          }
        } catch (err) {
          showToast('Could not save ' + tab.path + ': ' + (err instanceof Error ? err.message : String(err)), 'error');
          return false;
        }
      }
      renderTabs();
      renderTree();
      updateStatusFooter();
      return true;
    }

    async function runWorkspaceReview() {
      if (activeReviewAbortController) {
        try { activeReviewAbortController.abort(); } catch {}
      }
      const controller = new AbortController();
      activeReviewAbortController = controller;
      const timeoutHandle = setTimeout(() => {
        try { controller.abort('timeout'); } catch {}
      }, 90000);

      state.reviewGeneration++;
      const myGen = state.reviewGeneration;
      state.reviewing = true;
      state.reviewError = null;
      const btn = document.getElementById('run-review-btn');
      btn.textContent = 'Reviewing...';
      btn.disabled = true;

      // Ensure inspector panel is visible and immediately reflects scanning state
      const rightPanel = document.getElementById('right-panel');
      if (rightPanel && rightPanel.classList.contains('hidden')) {
        toggleProblemsPanel(true);
      }
      renderFindings();
      renderSummary();

      const modelId = state.selectedModelId || undefined;
      const activeModel = state.models.find(m => m.id === modelId);
      const label = state.displayRootName || state.rootName;
      logOutput('Reviewing ' + label + ' with ' + (activeModel ? activeModel.name : 'default') + '...');

      try {
        // Save any unsaved file edits directly to disk before reviewing so disk & editor match
        await flushDirtyTabsToDisk();
        if (myGen !== state.reviewGeneration) return;

        let payload;
        if (state.mode === 'workspace') {
          payload = { path: state.rootName, modelId, noCache: true };
        } else {
          const filesObj = {};
          for (const [k, v] of state.localFiles.entries()) filesObj[k] = v;
          for (const tab of state.openTabs) filesObj[tab.path] = tab.content;
          payload = { files: filesObj, rootName: state.rootName, modelId, noCache: true };
        }

        const res = await fetch('/api/review', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        const data = await readJsonSafe(res);
        if (myGen !== state.reviewGeneration) return;

        if (res.ok) {
          state.reviewError = data.llm_error || null;
          state.report = data;
          state.fixedFindings.clear();
          state.fixErrors.clear();
          state.reviewing = false;
          renderTree();
          syncMonacoMarkers();
          renderFindings();
          renderSummary();
          if (state.inspectorTab === 'preview') renderLivePreview();
          const genBy = data.generated_by
            ? (data.generated_by.agentName + ' · ' + data.generated_by.modelId)
            : getActiveModelLabel();
          const count = (data.findings || []).length;
          logOutput('Review finished [' + genBy + ']: ' + count + ' findings (' + (data.duration_seconds || 0) + 's)');
          if (state.reviewError) {
            showToast(state.reviewError, 'error', 5500);
          } else {
            showToast('Review complete: ' + count + ' finding' + (count === 1 ? '' : 's') + ' (' + (data.duration_seconds || 0) + 's)', 'success', 2600);
          }
        } else {
          const errMsg = data.error || ('Review failed (HTTP ' + res.status + ')');
          state.reviewError = errMsg;
          state.reviewing = false;
          if (data && data.report) {
            state.report = data.report;
          } else if (!state.report || state.report.repo_path !== label) {
            state.report = {
              repo_path: label,
              scanned_files_count: collectAllWorkspaceFiles(state.tree).length,
              total_estimated_tokens: 0,
              duration_seconds: 0,
              triage: {
                risk_level: 'high',
                reason: errMsg,
                plain_english_summary: 'Review failed: ' + errMsg,
                cohorts: []
              },
              findings: (state.report && state.report.findings) || []
            };
          }
          renderTree();
          syncMonacoMarkers();
          renderFindings();
          renderSummary();
          logOutput('Review error: ' + errMsg);
          showToast(errMsg, 'error', 6000);
        }
      } catch (err) {
        if (myGen !== state.reviewGeneration) return;
        const isTimeout = err && (err.name === 'AbortError' || String(err).includes('timeout'));
        const errMsg = isTimeout
          ? 'Review request timed out or was cancelled. Try Offline Rule Evaluator or check your model endpoint.'
          : (err instanceof Error ? err.message : String(err));
        state.reviewError = errMsg;
        state.reviewing = false;
        if (!state.report) {
          state.report = {
            repo_path: label,
            scanned_files_count: collectAllWorkspaceFiles(state.tree).length,
            total_estimated_tokens: 0,
            duration_seconds: 0,
            triage: {
              risk_level: 'high',
              reason: errMsg,
              plain_english_summary: 'Review request failed: ' + errMsg,
              cohorts: []
            },
            findings: []
          };
        }
        renderTree();
        syncMonacoMarkers();
        renderFindings();
        renderSummary();
        logOutput('Review request failed: ' + errMsg);
        showToast(errMsg, 'error', 6000);
      } finally {
        clearTimeout(timeoutHandle);
        if (activeReviewAbortController === controller) {
          activeReviewAbortController = null;
        }
        if (myGen === state.reviewGeneration) {
          state.reviewing = false;
          btn.textContent = 'Review';
          btn.disabled = false;
        }
      }
    }

    function updateStatusFooter() {
      const activeAiEl = document.getElementById('status-active-ai');
      if (activeAiEl) activeAiEl.textContent = 'AI: ' + getActiveModelLabel();
      const tab = getActiveTab();
      const langEl = document.getElementById('status-lang');
      const saveEl = document.getElementById('status-save-state');
      if (!tab) {
        document.getElementById('status-cursor').textContent = 'Ln 1, Col 1';
        langEl.textContent = 'Plain Text';
        saveEl.textContent = 'Ready';
        return;
      }
      langEl.textContent = getMonacoLanguage(tab.path);
      saveEl.textContent = tab.dirty ? 'Unsaved · Ctrl+S' : 'Saved';
    }

    function renderTabs() {
      const container = document.getElementById('editor-tabs');
      container.innerHTML = '';

      for (const tab of state.openTabs) {
        const isActive = tab.path === state.activeFile;
        const el = document.createElement('div');
        el.className = 'h-full px-3 flex items-center gap-2 border-r border-hairline cursor-pointer text-xs font-mono shrink-0 transition-colors ' +
          (isActive ? 'bg-canvas text-main border-b-2 border-b-[var(--accent-line)]' : 'bg-panel text-sub hover:text-main hover-item');
        el.onclick = () => openFile(tab.path);

        const label = document.createElement('span');
        label.className = 'whitespace-nowrap';
        label.textContent = tab.path.split('/').pop() + (tab.dirty ? ' *' : '');

        const closeBtn = document.createElement('button');
        closeBtn.className = 'text-muted-ink hover:text-main leading-none px-0.5';
        closeBtn.textContent = '×';
        closeBtn.onclick = (e) => closeTab(tab.path, e);

        el.appendChild(label);
        el.appendChild(closeBtn);
        container.appendChild(el);
      }

      const activeTab = getActiveTab();
      const saveBtn = document.getElementById('save-btn');
      const fmtBtn = document.getElementById('format-btn');
      if (activeTab) {
        saveBtn.classList.remove('hidden');
        saveBtn.className = activeTab.dirty
          ? 'btn-primary px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0'
          : 'btn-secondary px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0';
        fmtBtn.classList.toggle('hidden', !isExtEnabled('veriq.prettier-lite'));
      } else {
        saveBtn.classList.add('hidden');
        fmtBtn.classList.add('hidden');
      }

      const bSep = document.getElementById('breadcrumb-sep');
      const bFile = document.getElementById('breadcrumb-file');
      if (activeTab) {
        bSep.classList.remove('hidden');
        bFile.classList.remove('hidden');
        bFile.textContent = activeTab.path;
      } else {
        bSep.classList.add('hidden');
        bFile.classList.add('hidden');
      }
    }

    function renderTree() {
      const container = document.getElementById('file-tree');
      container.innerHTML = '';

      const countsByFile = new Map();
      for (const f of getAllActiveFindings()) countsByFile.set(f.file, (countsByFile.get(f.file) || 0) + 1);

      if (state.tree.length === 0) {
        container.innerHTML = '<div class="px-3 py-4 text-xs text-muted-ink">Empty folder. Use New File above.</div>';
        return;
      }

      const renderNodes = (nodes, depth) => {
        for (const node of nodes) {
          const row = document.createElement('div');
          const isActive = node.type === 'file' && state.activeFile === node.path;
          row.className = 'group flex items-center justify-between gap-1.5 px-2 py-1 rounded cursor-pointer transition-colors ' +
            (isActive ? 'bg-active-item text-main' : 'text-sub hover-item hover:text-main');
          row.style.paddingLeft = (8 + depth * 12) + 'px';

          if (state.renamingPath === node.path) {
            const input = document.createElement('input');
            input.type = 'text';
            input.value = node.path;
            input.className = 'input-field w-full px-1.5 py-0.5 text-xs font-mono rounded';
            input.onkeydown = async (e) => {
              if (e.key === 'Enter') { e.preventDefault(); await commitRename(node.path, input.value.trim()); }
              else if (e.key === 'Escape') { state.renamingPath = null; renderTree(); }
            };
            input.onblur = () => { state.renamingPath = null; renderTree(); };
            row.appendChild(input);
            container.appendChild(row);
            setTimeout(() => { input.focus(); input.select(); }, 0);
            continue;
          }

          const left = document.createElement('div');
          left.className = 'flex items-center gap-1.5 min-w-0 flex-1';

          if (node.type === 'folder') {
            const expanded = state.expandedFolders.has(node.path);
            left.innerHTML = \`
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="shrink-0 transition-transform \${expanded ? 'rotate-90' : ''}"><polyline points="9 18 15 12 9 6"/></svg>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" class="shrink-0 text-sub"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
              <span class="truncate font-mono text-xs">\${escapeHtml(node.name)}</span>
            \`;
            row.onclick = () => {
              if (state.expandedFolders.has(node.path)) state.expandedFolders.delete(node.path);
              else state.expandedFolders.add(node.path);
              renderTree();
            };
          } else {
            const openTab = state.openTabs.find(t => t.path === node.path);
            const dirtyMark = openTab && openTab.dirty ? '<span class="text-main font-semibold ml-1">*</span>' : '';
            left.innerHTML = \`
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" class="shrink-0 text-muted-ink"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              <span class="truncate font-mono text-xs">\${escapeHtml(node.name)}\${dirtyMark}</span>
            \`;
            row.onclick = () => openFile(node.path);
          }

          const right = document.createElement('div');
          right.className = 'flex items-center gap-1 shrink-0';
          const actions = document.createElement('div');
          actions.className = 'hidden group-hover:flex items-center gap-0.5';

          const renameBtn = document.createElement('button');
          renameBtn.title = 'Rename';
          renameBtn.className = 'p-0.5 text-sub hover:text-main';
          renameBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
          renameBtn.onclick = (e) => { e.stopPropagation(); state.renamingPath = node.path; renderTree(); };

          const delBtn = document.createElement('button');
          delBtn.title = 'Delete';
          delBtn.className = 'p-0.5 text-sub hover-error';
          delBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>';
          delBtn.onclick = (e) => { e.stopPropagation(); openDeleteModal(node.path); };

          actions.appendChild(renameBtn);
          actions.appendChild(delBtn);
          right.appendChild(actions);

          if (node.type === 'file') {
            const count = countsByFile.get(node.path) || 0;
            if (count > 0) {
              const cnt = document.createElement('span');
              cnt.className = 'text-[11px] font-mono tabular-nums text-sub group-hover:hidden pl-1';
              cnt.textContent = String(count);
              right.appendChild(cnt);
            }
          }

          row.appendChild(left);
          row.appendChild(right);
          container.appendChild(row);
          if (node.type === 'folder' && state.expandedFolders.has(node.path) && node.children) renderNodes(node.children, depth + 1);
        }
      };
      renderNodes(state.tree, 0);
    }

    // Search
    let searchTimer = null;
    document.getElementById('search-input').addEventListener('input', (e) => {
      const q = e.target.value.trim();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => runFolderSearch(q), 180);
    });

    async function runFolderSearch(q) {
      const container = document.getElementById('search-results');
      if (!q) {
        container.innerHTML = '<div class="p-3 text-muted-ink">Type to search inside the active folder.</div>';
        return;
      }
      let results = [];
      if (state.mode === 'workspace') {
        try {
          const res = await fetch('/api/fs/search?root=' + encodeURIComponent(state.rootName) + '&q=' + encodeURIComponent(q));
          const data = await readJsonSafe(res);
          results = data.results || [];
        } catch (err) {
          container.innerHTML = '<div class="p-3 text-error">' + escapeHtml(String(err)) + '</div>';
          return;
        }
      } else {
        const needle = q.toLowerCase();
        for (const [filePath, text] of state.localFiles.entries()) {
          text.split(/\\r?\\n/).forEach((line, idx) => {
            if (line.toLowerCase().includes(needle) && results.length < 100) results.push({ file: filePath, line: idx + 1, text: line.trim() });
          });
        }
      }
      container.innerHTML = '';
      if (results.length === 0) {
        container.innerHTML = '<div class="p-3 text-sub">No matches found.</div>';
        return;
      }
      for (const r of results) {
        const btn = document.createElement('button');
        btn.className = 'w-full text-left px-3 py-2 hover-item transition-colors space-y-0.5';
        btn.innerHTML = \`
          <div class="font-mono text-[11px] text-main truncate">\${escapeHtml(r.file)}:\${r.line}</div>
          <div class="font-mono text-[11px] text-sub truncate">\${escapeHtml(r.text)}</div>
        \`;
        btn.onclick = () => openFile(r.file, r.line);
        container.appendChild(btn);
      }
    }

    // Agents & Models
    function renderModelSelect() {
      const sel = document.getElementById('model-select');
      sel.innerHTML = '';
      for (const m of state.models) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.name;
        if (m.id === state.selectedModelId) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.onchange = () => {
        confirmAndActivateModel(sel.value);
      };
    }

    function renderModelsList() {
      const container = document.getElementById('models-list');
      container.innerHTML = '';
      for (const m of state.models) {
        const active = m.id === state.selectedModelId;
        const testResult = state.modelTestStatus.get(m.id);
        const row = document.createElement('div');
        row.className = 'p-3 space-y-1.5 ' + (active ? 'bg-active-item' : 'hover-item');

        row.innerHTML = \`
          <div class="flex items-center justify-between gap-2">
            <button class="select-model-btn text-left text-xs font-medium text-main hover:underline truncate">
              \${escapeHtml(m.name)}
            </button>
            <span class="text-[11px] font-mono text-sub shrink-0">\${active ? 'Active' : escapeHtml(m.providerType)}</span>
          </div>
          <div class="text-[11px] text-sub truncate">\${escapeHtml(m.role || m.modelId)}</div>
          <div class="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
            <span style="\${m.envKeyConfigured ? 'color: var(--sev-ok)' : 'color: var(--sev-medium)'}">
              \${m.envKeyVar ? (m.envKeyConfigured ? m.envKeyVar + ' ready' : m.envKeyVar + ' unset') : 'No key required'}
            </span>
            <div class="flex items-center gap-2 shrink-0">
              <button class="test-model-btn text-sub hover:text-main">Test</button>
              <button class="cfg-model-btn text-sub hover:text-main">Instructions</button>
            </div>
          </div>
          \${testResult ? \`<div class="text-[11px]" style="\${testResult.pending ? 'color: var(--text-secondary)' : (testResult.ok ? 'color: var(--sev-ok)' : 'color: var(--sev-critical)')}">\${escapeHtml(testResult.message)}</div>\` : ''}
        \`;

        row.querySelector('.select-model-btn').onclick = () => { confirmAndActivateModel(m.id); };
        row.querySelector('.test-model-btn').onclick = () => testModelConnection(m.id);
        row.querySelector('.cfg-model-btn').onclick = () => { openSettingsModal('agents'); editAgentInSettings(m); };
        container.appendChild(row);
      }
    }

    async function testModelConnection(id) {
      state.modelTestStatus.set(id, { ok: true, message: 'Testing connection...' });
      renderModelsList();
      renderSettingsAgents();
      try {
        const res = await fetch('/api/models/' + encodeURIComponent(id) + '/test', { method: 'POST' });
        const data = await readJsonSafe(res);
        state.modelTestStatus.set(id, data);
      } catch (err) {
        state.modelTestStatus.set(id, { ok: false, message: String(err) });
      }
      renderModelsList();
      renderSettingsAgents();
    }

    async function deleteCustomModel(id) {
      try {
        const res = await fetch('/api/models/' + encodeURIComponent(id), { method: 'DELETE' });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          const msg = data.error || ('Delete model failed (HTTP ' + res.status + ')');
          logOutput(msg);
          showToast(msg, 'error');
          return;
        }
        state.models = data.models;
        state.envStatus = data.envStatus;
        if (state.selectedModelId === id) setActiveModel('mock-default');
        renderModelSelect();
        renderModelsList();
        renderSettingsAgents();
      } catch (err) {
        const msg = 'Delete model failed: ' + (err instanceof Error ? err.message : String(err));
        logOutput(msg);
        showToast(msg, 'error');
      }
    }

    // Extensions & Open VSX Marketplace
    function setExtTab(tab) {
      state.extTab = tab;
      document.getElementById('ext-tab-installed').className = tab === 'installed'
        ? 'px-2 py-1 text-[11px] font-medium rounded bg-active-item text-main whitespace-nowrap'
        : 'px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap';
      document.getElementById('ext-tab-marketplace').className = tab === 'marketplace'
        ? 'px-2 py-1 text-[11px] font-medium rounded bg-active-item text-main whitespace-nowrap'
        : 'px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap';
      document.getElementById('extensions-list').classList.toggle('hidden', tab !== 'installed');
      document.getElementById('marketplace-pane').classList.toggle('hidden', tab !== 'marketplace');
      if (tab === 'marketplace' && state.marketplaceResults.length === 0) searchOpenVsx('python');
    }

    document.getElementById('openvsx-search').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') searchOpenVsx();
    });

    function quickSearchOpenVsx(q) {
      document.getElementById('openvsx-search').value = q;
      searchOpenVsx(q);
    }

    async function searchOpenVsx(overrideQ) {
      const q = (typeof overrideQ === 'string' ? overrideQ : document.getElementById('openvsx-search').value).trim() || 'python';
      const listEl = document.getElementById('openvsx-results');
      listEl.innerHTML = '<div class="p-3 text-xs text-sub">Searching Open VSX registry...</div>';
      try {
        const res = await fetch('/api/extensions/marketplace?q=' + encodeURIComponent(q));
        const data = await readJsonSafe(res);
        if (!res.ok) {
          listEl.innerHTML = '<div class="p-3 text-xs text-error">' + escapeHtml(data.error || 'Marketplace unavailable') + '</div>';
          return;
        }
        state.marketplaceResults = data.results || [];
        renderMarketplaceResults();
      } catch (err) {
        listEl.innerHTML = '<div class="p-3 text-xs text-error">' + escapeHtml(String(err)) + '</div>';
      }
    }

    function renderMarketplaceResults() {
      const listEl = document.getElementById('openvsx-results');
      listEl.innerHTML = '';
      if (state.marketplaceResults.length === 0) {
        listEl.innerHTML = '<div class="p-3 text-xs text-sub">No extensions matched your query.</div>';
        return;
      }

      const installedIds = new Set(state.extensions.map(e => e.id));
      for (const item of state.marketplaceResults) {
        const isInstalled = installedIds.has(item.id);
        const row = document.createElement('div');
        row.className = 'p-3 space-y-1.5 hover-item';
        const dlText = item.downloadCount ? Number(item.downloadCount).toLocaleString() + ' installs' : '';
        row.innerHTML = \`
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-main truncate">\${escapeHtml(item.displayName)}</span>
            <button class="install-vsx-btn px-2 py-0.5 text-[11px] font-medium rounded shrink-0 \${isInstalled ? 'btn-secondary text-sub' : 'btn-primary'}" \${isInstalled ? 'disabled' : ''}>
              \${isInstalled ? 'Installed' : 'Install'}
            </button>
          </div>
          <div class="text-[11px] text-sub leading-relaxed line-clamp-2">\${escapeHtml(item.description)}</div>
          <div class="text-[11px] font-mono text-muted-ink truncate">
            \${escapeHtml(item.namespace)}.\${escapeHtml(item.name)} · v\${escapeHtml(item.version)}\${dlText ? ' · ' + escapeHtml(dlText) : ''}
          </div>
        \`;
        if (!isInstalled) {
          const btn = row.querySelector('.install-vsx-btn');
          btn.onclick = () => installOpenVsxExtension(item.namespace, item.name, btn);
        }
        listEl.appendChild(row);
      }
    }

    async function installOpenVsxExtension(namespace, name, btnEl) {
      if (btnEl) { btnEl.textContent = 'Installing...'; btnEl.disabled = true; }
      try {
        const res = await fetch('/api/extensions/install-openvsx', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ namespace, name })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          if (btnEl) { btnEl.textContent = 'Retry'; btnEl.disabled = false; }
          const msg = 'Failed to install ' + namespace + '.' + name + ': ' + (data.error || 'Error');
          logOutput(msg);
          showToast(msg, 'error');
          return;
        }
        state.extensions = data.extensions;
        if (state.monacoReady && state.monacoApi) {
          applyExtensionThemes(state.monacoApi);
          if (data.extension.themeData) {
            state.monacoApi.editor.setTheme(data.extension.themeData.id);
            state.activeThemeId = data.extension.themeData.id;
          }
        }
        renderExtensionsList();
        renderMarketplaceResults();
        logOutput('Installed Open VSX extension: ' + data.extension.name);
        showToast('Installed ' + data.extension.name, 'success');
      } catch (err) {
        if (btnEl) { btnEl.textContent = 'Retry'; btnEl.disabled = false; }
        const msg = 'Failed to install ' + namespace + '.' + name + ': ' + (err instanceof Error ? err.message : String(err));
        logOutput(msg);
        showToast(msg, 'error');
      }
    }

    function openExtMdModal(ext) {
      state.pendingExtMdId = ext.id;
      document.getElementById('ext-md-title').textContent = ext.name + ' — instructions.md';
      document.getElementById('ext-md-textarea').value = ext.instructionsMd || '';
      document.getElementById('ext-md-modal').classList.remove('hidden');
    }

    function closeExtMdModal() {
      state.pendingExtMdId = null;
      document.getElementById('ext-md-modal').classList.add('hidden');
    }

    async function saveExtMdModal() {
      const id = state.pendingExtMdId;
      if (!id) return;
      const md = document.getElementById('ext-md-textarea').value;
      try {
        const res = await fetch('/api/extensions/' + encodeURIComponent(id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instructionsMd: md })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          const msg = data.error || ('Failed to save instructions.md (HTTP ' + res.status + ')');
          logOutput(msg);
          showToast(msg, 'error');
          return;
        }
        state.extensions = data.extensions;
        closeExtMdModal();
        renderExtensionsList();
        await runWorkspaceReview();
      } catch (err) {
        const msg = 'Failed to save extension instructions.md: ' + (err instanceof Error ? err.message : String(err));
        logOutput(msg);
        showToast(msg, 'error');
      }
    }

    function renderExtensionsList() {
      const container = document.getElementById('extensions-list');
      container.innerHTML = '';

      for (const ext of state.extensions) {
        const row = document.createElement('div');
        row.className = 'p-3 space-y-1.5 hover-item';
        const hasTheme = Boolean(ext.themeData);
        const themeActive = hasTheme && state.activeThemeId === ext.themeData.id;

        row.innerHTML = \`
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-main truncate">\${escapeHtml(ext.name)}</span>
            <button class="toggle-ext-btn px-2 py-0.5 text-[11px] font-medium rounded border transition-colors shrink-0 \${ext.enabled ? 'bg-active-item text-main border-[var(--accent-line)]' : 'bg-canvas text-sub border-hairline'}">
              \${ext.enabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
          <div class="text-[11px] text-sub leading-relaxed">\${escapeHtml(ext.description)}</div>
          <div class="flex items-center justify-between gap-2 text-[11px] text-muted-ink pt-0.5">
            <span class="truncate">\${escapeHtml(ext.author)} · \${escapeHtml(ext.source || ext.kind)} · v\${escapeHtml(ext.version)}</span>
            <div class="flex items-center gap-2 shrink-0">
              \${!ext.builtIn ? '<button class="edit-extmd-btn text-main hover:underline">instructions.md</button>' : ''}
              \${hasTheme ? \`<button class="apply-theme-btn text-main hover:underline">\${themeActive ? 'Reset Theme' : 'Use Theme'}</button>\` : ''}
              \${!ext.builtIn ? '<button class="del-ext-btn text-sub hover-error">Uninstall</button>' : ''}
            </div>
          </div>
        \`;

        row.querySelector('.toggle-ext-btn').onclick = () => toggleExtension(ext.id, !ext.enabled);
        const mdBtn = row.querySelector('.edit-extmd-btn');
        if (mdBtn) mdBtn.onclick = () => openExtMdModal(ext);
        const themeBtn = row.querySelector('.apply-theme-btn');
        if (themeBtn && state.monacoApi) {
          themeBtn.onclick = () => {
            if (themeActive) {
              state.activeThemeId = null;
              applyUiTheme();
            } else {
              state.activeThemeId = ext.themeData.id;
              state.monacoApi.editor.setTheme(ext.themeData.id);
            }
            renderExtensionsList();
          };
        }
        const delBtn = row.querySelector('.del-ext-btn');
        if (delBtn) delBtn.onclick = () => removeCustomExtension(ext.id);
        container.appendChild(row);
      }
    }

    async function toggleExtension(id, enabled) {
      try {
        const res = await fetch('/api/extensions/' + encodeURIComponent(id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          const msg = data.error || ('Toggle extension failed (HTTP ' + res.status + ')');
          logOutput(msg);
          showToast(msg, 'error');
          return;
        }
        state.extensions = data.extensions;
        renderExtensionsList();
        renderTabs();
        if (id === 'veriq.editor-minimap' && state.monacoEditor) {
          state.monacoEditor.updateOptions({ minimap: { enabled }, wordWrap: enabled || state.prefs.wordWrap ? 'on' : 'off' });
        }
        for (const tab of state.openTabs) state.liveSuggestionsByFile.set(tab.path, computeLiveSuggestions(tab.path, tab.content));
        await runWorkspaceReview();
      } catch (err) {
        const msg = 'Toggle extension failed: ' + (err instanceof Error ? err.message : String(err));
        logOutput(msg);
        showToast(msg, 'error');
      }
    }

    function toggleAddExtensionForm(force) {
      setExtTab('installed');
      const el = document.getElementById('add-ext-form');
      document.getElementById('add-ext-error').classList.add('hidden');
      if (typeof force === 'boolean') el.classList.toggle('hidden', !force);
      else el.classList.toggle('hidden');
    }

    async function submitAddExtension() {
      const errEl = document.getElementById('add-ext-error');
      errEl.classList.add('hidden');
      const payload = {
        name: document.getElementById('ext-name').value.trim(),
        extensions: document.getElementById('ext-files').value.trim(),
        pattern: document.getElementById('ext-pattern').value.trim() || undefined,
        category: document.getElementById('ext-category').value,
        severity: document.getElementById('ext-severity').value,
        title: document.getElementById('ext-title').value.trim() || undefined,
        suggested_fix: document.getElementById('ext-fix').value,
        instructionsMd: document.getElementById('ext-instructions-md').value.trim() || undefined,
      };
      try {
        const res = await fetch('/api/extensions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          errEl.textContent = data.error || 'Failed to install extension';
          errEl.classList.remove('hidden');
          return;
        }
        state.extensions = data.extensions;
        document.getElementById('ext-name').value = '';
        document.getElementById('ext-pattern').value = '';
        document.getElementById('ext-title').value = '';
        document.getElementById('ext-fix').value = '';
        document.getElementById('ext-instructions-md').value = '';
        toggleAddExtensionForm(false);
        renderExtensionsList();
        await runWorkspaceReview();
      } catch (err) {
        errEl.textContent = String(err);
        errEl.classList.remove('hidden');
      }
    }

    async function removeCustomExtension(id) {
      try {
        const res = await fetch('/api/extensions/' + encodeURIComponent(id), { method: 'DELETE' });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          const msg = data.error || ('Remove extension failed (HTTP ' + res.status + ')');
          logOutput(msg);
          showToast(msg, 'error');
          return;
        }
        state.extensions = data.extensions;
        renderExtensionsList();
        renderMarketplaceResults();
        await runWorkspaceReview();
      } catch (err) {
        const msg = 'Remove extension failed: ' + (err instanceof Error ? err.message : String(err));
        logOutput(msg);
        showToast(msg, 'error');
      }
    }

    // Inspector & Findings (Zero loud CRITICAL / AI blue slop)
    function setInspectorTab(tabName) {
      if (tabName === 'preview' && state.prefs.livePreviewEnabled === false) {
        tabName = 'problems';
      }
      state.inspectorTab = tabName;
      document.getElementById('panel-problems').classList.toggle('hidden', tabName !== 'problems');
      document.getElementById('panel-summary').classList.toggle('hidden', tabName !== 'summary');
      const prevPanel = document.getElementById('panel-preview');
      if (prevPanel) prevPanel.classList.toggle('hidden', tabName !== 'preview');
      document.getElementById('tab-problems').className = tabName === 'problems'
        ? 'px-2.5 py-1 text-xs font-medium text-main bg-active-item rounded transition-colors whitespace-nowrap'
        : 'px-2.5 py-1 text-xs font-medium text-sub hover:text-main rounded transition-colors whitespace-nowrap';
      document.getElementById('tab-summary').className = tabName === 'summary'
        ? 'px-2.5 py-1 text-xs font-medium text-main bg-active-item rounded transition-colors whitespace-nowrap'
        : 'px-2.5 py-1 text-xs font-medium text-sub hover:text-main rounded transition-colors whitespace-nowrap';
      const tabPrev = document.getElementById('tab-preview');
      if (tabPrev) {
        tabPrev.className = tabName === 'preview'
          ? 'px-2 py-1 text-[11px] font-medium text-main bg-active-item rounded transition-colors whitespace-nowrap'
          : 'px-2 py-1 text-[11px] font-medium text-sub hover:text-main rounded transition-colors whitespace-nowrap';
      }
      if (tabName === 'preview') renderLivePreview();
    }

    function setScopeFilter(scope) {
      state.scopeFilter = scope;
      document.getElementById('scope-file').className = scope === 'file'
        ? 'px-2 py-1 text-[11px] font-medium rounded bg-active-item text-main whitespace-nowrap'
        : 'px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap';
      document.getElementById('scope-all').className = scope === 'all'
        ? 'px-2 py-1 text-[11px] font-medium rounded bg-active-item text-main whitespace-nowrap'
        : 'px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap';
      renderFindings();
    }

    function setCatFilter(cat) {
      state.catFilter = cat;
      document.querySelectorAll('.cat-btn').forEach(btn => {
        const active = btn.getAttribute('data-cat') === cat;
        btn.className = active
          ? 'cat-btn px-2 py-1 text-[11px] font-medium rounded bg-active-item text-main whitespace-nowrap'
          : 'cat-btn px-2 py-1 text-[11px] font-medium rounded text-sub hover:text-main whitespace-nowrap';
      });
      renderFindings();
    }

    function renderFindings() {
      const container = document.getElementById('findings-list');
      const all = getAllActiveFindings();
      document.getElementById('problems-count').textContent = String(all.length);

      let list = all;
      if (state.scopeFilter === 'file' && state.activeFile) list = list.filter(f => f.file === state.activeFile);
      if (state.catFilter === 'suggestions') {
        list = list.filter(f => f.scanner === 'static-suggestion' || f.scanner === 'live-suggestion' || f.scanner === 'extension' || f.severity === 'low' || f.severity === 'info');
      } else if (state.catFilter !== 'all') {
        list = list.filter(f => (f.category || '').toLowerCase() === state.catFilter);
      }

      document.getElementById('filtered-label').textContent = list.length + ' shown';
      container.innerHTML = '';

      if (state.reviewing) {
        const progBanner = document.createElement('div');
        progBanner.className = 'p-3 border-b border-hairline bg-canvas space-y-1 text-xs';
        progBanner.innerHTML = \`
          <div class="font-medium text-main">Reviewing \${escapeHtml(state.displayRootName || state.rootName)}...</div>
          <div class="text-[11px] text-sub">Running static &amp; AI checks via \${escapeHtml(getActiveModelLabel())}.</div>
        \`;
        container.appendChild(progBanner);
      }

      if (state.reviewError) {
        const errBanner = document.createElement('div');
        errBanner.className = 'p-3 border-b border-hairline bg-canvas space-y-2 text-xs';
        errBanner.innerHTML = \`
          <div class="font-medium" style="color: var(--sev-critical)">AI Review Error</div>
          <div class="text-sub leading-relaxed">\${escapeHtml(state.reviewError)}</div>
          <div class="flex flex-wrap items-center gap-2 pt-0.5">
            <button type="button" class="err-offline-btn btn-secondary px-2 py-1 text-[11px] rounded">Use Offline Evaluator</button>
            <button type="button" class="err-settings-btn btn-secondary px-2 py-1 text-[11px] rounded">AI Settings</button>
          </div>
        \`;
        const offBtn = errBanner.querySelector('.err-offline-btn');
        if (offBtn) offBtn.onclick = async () => { setActiveModel('mock-default'); await runWorkspaceReview(); };
        const cfgBtn = errBanner.querySelector('.err-settings-btn');
        if (cfgBtn) cfgBtn.onclick = () => openSettingsModal('agents');
        container.appendChild(errBanner);
      }

      if (list.length === 0) {
        if (!state.reviewing) {
          const emptyMsg = document.createElement('div');
          emptyMsg.className = 'p-6 text-xs text-sub';
          emptyMsg.textContent = 'No issues or suggestions match this filter.';
          container.appendChild(emptyMsg);
        }
        return;
      }

      const sevMeta = {
        critical: { label: 'Error', style: 'color: var(--sev-critical)' },
        high: { label: 'High', style: 'color: var(--sev-high)' },
        medium: { label: 'Warning', style: 'color: var(--sev-medium)' },
        low: { label: 'Suggestion', style: 'color: var(--text-secondary)' },
        info: { label: 'Note', style: 'color: var(--text-muted)' },
      };

      for (const f of list) {
        const item = document.createElement('div');
        item.className = 'p-3.5 hover-item transition-colors space-y-2';

        const sev = (f.severity || 'low').toLowerCase();
        const meta = sevMeta[sev] || sevMeta.info;
        const label = (f.scanner === 'static-suggestion' || f.scanner === 'live-suggestion') ? 'Suggestion' : (f.scanner === 'extension' ? 'Rule' : meta.label);
        const hasCodeFix = Boolean(f.suggested_fix && f.scanner !== 'static-regex');
        const reportGen = state.report && state.report.generated_by ? (state.report.generated_by.agentName + ' (' + state.report.generated_by.modelId + ')') : 'Veriq Core';
        const extSource = f.generated_by || f.extension_name || (f.scanner === 'llm' ? reportGen : f.scanner) || reportGen;
        const fKey = getFindingKey(f);
        const fixedInfo = state.fixedFindings.get(fKey);
        const fixErr = state.fixErrors.get(fKey);

        item.innerHTML = \`
          <div class="flex items-center justify-between gap-2 text-[11px]">
            <div class="flex items-center gap-1.5 min-w-0 truncate">
              <span class="font-medium shrink-0" style="\${meta.style}">\${escapeHtml(label)}</span>
              <span class="text-muted-ink" aria-hidden="true">·</span>
              <span class="text-sub shrink-0">\${escapeHtml(f.category)}</span>
              <span class="text-muted-ink" aria-hidden="true">·</span>
              <button class="jump-link font-mono text-sub hover:text-main truncate">
                \${escapeHtml(f.file)}:\${Number(f.line_start || 1)}
              </button>
            </div>
            <span class="text-[10px] font-mono text-sub bg-panel border border-hairline px-1.5 py-0.5 rounded shrink-0 truncate max-w-[170px]" title="Generated by">
              AI: \${escapeHtml(extSource)}
            </span>
          </div>
          <div class="finding-title text-xs font-medium text-main leading-snug cursor-pointer">
            \${escapeHtml(f.title)}
          </div>
          <p class="text-xs text-sub leading-relaxed">\${escapeHtml(f.explanation)}</p>
          \${f.suggested_fix ? \`
            <div class="pt-1 space-y-1.5">
              <div class="text-[10px] text-sub font-mono">Generated by \${escapeHtml(extSource)}</div>
              <pre class="bg-canvas border border-hairline rounded p-2 text-[11px] text-main overflow-x-auto"><code>\${escapeHtml(f.suggested_fix)}</code></pre>
            </div>
          \` : ''}
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <button class="ask-ai-fix-btn \${fixedInfo ? 'btn-secondary' : 'btn-primary'} px-2.5 py-1 text-[11px] font-medium rounded">
              \${fixedInfo ? 'Fixed by AI ✓' : 'Ask AI to Fix'}
            </button>
            \${hasCodeFix ? \`<button class="apply-fix-btn btn-secondary px-2.5 py-1 text-[11px] font-medium rounded">Apply Suggestion</button>\` : ''}
            <button class="goto-btn px-2 py-1 text-[11px] text-sub hover:text-main">Go to line</button>
          </div>
          \${fixedInfo ? \`
            <div class="text-[11px] leading-snug" style="color: var(--sev-ok)">
              Fixed &amp; saved Ln \${escapeHtml(fixedInfo.lines)} in \${escapeHtml(f.file)} by \${escapeHtml(fixedInfo.by)}: \${escapeHtml(fixedInfo.explanation)}
            </div>
          \` : ''}
          \${fixErr ? \`
            <div class="text-[11px] leading-snug" style="color: var(--sev-critical)">
              \${escapeHtml(fixErr)}
            </div>
          \` : ''}
        \`;

        item.querySelector('.jump-link').onclick = () => openFile(f.file, Number(f.line_start || 1));
        item.querySelector('.finding-title').onclick = () => openFile(f.file, Number(f.line_start || 1));
        const gotoBtn = item.querySelector('.goto-btn');
        if (gotoBtn) gotoBtn.onclick = () => openFile(f.file, Number(f.line_start || 1));
        const askAiBtn = item.querySelector('.ask-ai-fix-btn');
        if (askAiBtn) askAiBtn.onclick = () => askAiToFixFinding(f, askAiBtn);
        const applyBtn = item.querySelector('.apply-fix-btn');
        if (applyBtn) applyBtn.onclick = () => applySuggestedFix(f);
        container.appendChild(item);
      }
    }

    // Compact Live & Library Preview + Project Description Generator
    function collectAllTreePaths(nodes, out = []) {
      for (const n of nodes || []) {
        if (n.type === 'file') out.push(n.path);
        else if (n.children) collectAllTreePaths(n.children, out);
      }
      return out;
    }

    async function readProjectFileText(filePath) {
      const openTab = state.openTabs.find(t => t.path === filePath);
      if (openTab) return openTab.content;
      if (state.mode === 'local') return state.localFiles.get(filePath) || '';
      try {
        const res = await fetch('/api/fs/file?root=' + encodeURIComponent(state.rootName) + '&path=' + encodeURIComponent(filePath));
        if (res.ok) {
          const d = await readJsonSafe(res);
          return d.content || '';
        }
      } catch {}
      return '';
    }

    async function renderLivePreview() {
      if (state.prefs.livePreviewEnabled === false) return;
      const iframe = document.getElementById('live-preview-iframe');
      const runtimeEl = document.getElementById('live-preview-runtime');
      const modeLabel = document.getElementById('preview-mode-label');
      const runBtn = document.getElementById('preview-run-btn');
      if (!iframe || !runtimeEl) return;

      const allPaths = state.mode === 'local'
        ? Array.from(state.localFiles.keys())
        : collectAllTreePaths(state.tree);

      const hasWebEntry = allPaths.some(p =>
        p === 'index.html' ||
        p.endsWith('/index.html') ||
        p.endsWith('src/App.jsx') ||
        p.endsWith('src/App.tsx') ||
        p.endsWith('App.jsx') ||
        p.endsWith('App.tsx') ||
        (state.activeFile && (state.activeFile.endsWith('.html') || state.activeFile.endsWith('.jsx') || state.activeFile.endsWith('.tsx')))
      );

      if (hasWebEntry) {
        iframe.classList.remove('hidden');
        runtimeEl.classList.add('hidden');
        if (modeLabel) modeLabel.textContent = 'Web / Component Live Preview';
        if (runBtn) runBtn.textContent = 'Reload';

        const htmlPath = allPaths.find(p => p === 'index.html' || p.endsWith('/index.html')) || (state.activeFile && state.activeFile.endsWith('.html') ? state.activeFile : null);
        const cssPaths = allPaths.filter(p => p.endsWith('.css')).slice(0, 4);
        const reactPath = (state.activeFile && (state.activeFile.endsWith('.jsx') || state.activeFile.endsWith('.tsx')))
          ? state.activeFile
          : allPaths.find(p => p.endsWith('src/App.jsx') || p.endsWith('src/App.tsx') || p.endsWith('App.jsx') || p.endsWith('App.tsx'));

        const [htmlRaw, cssChunks, jsxRaw] = await Promise.all([
          htmlPath ? readProjectFileText(htmlPath) : Promise.resolve(''),
          Promise.all(cssPaths.map(readProjectFileText)),
          reactPath ? readProjectFileText(reactPath) : Promise.resolve('')
        ]);

        const combinedCss = cssChunks.join('\\n');
        let srcdoc = '';
        if (jsxRaw) {
          const safeSource = JSON.stringify(jsxRaw);
          srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;margin:0;padding:14px;background:#fff;color:#111}' + combinedCss + '</style></head><body><div id="root"></div><script>' +
            '(function(){' +
            'var rootEl=document.getElementById("root");' +
            'var hooks=[],hookIdx=0,renderFn=null;' +
            'function useState(init){var idx=hookIdx++;if(hooks.length<=idx)hooks[idx]=typeof init==="function"?init():init;return [hooks[idx],function(v){hooks[idx]=typeof v==="function"?v(hooks[idx]):v;rerender();}];}' +
            'function useEffect(fn){try{fn();}catch(e){}}' +
            'function h(tag,props){var children=[].slice.call(arguments,2);if(typeof tag==="function")return tag(Object.assign({},props,{children:children}));var el=document.createElement(tag);if(props){Object.keys(props).forEach(function(k){if(k==="className")el.className=props[k];else if(k.slice(0,2)==="on"&&typeof props[k]==="function")el.addEventListener(k.slice(2).toLowerCase(),props[k]);else if(k==="style"&&typeof props[k]==="object")Object.assign(el.style,props[k]);else if(k!=="key"&&k!=="children")el.setAttribute(k,props[k]);});}function appendChild(c){if(c==null||c===false)return;if(Array.isArray(c))c.forEach(appendChild);else if(c instanceof Node)el.appendChild(c);else el.appendChild(document.createTextNode(String(c)));}appendChild(children);return el;}' +
            'function transpileJsx(code){' +
            'code=code.replace(/import\\\\s+[\\\\s\\\\S]*?from\\\\s+[\\x27\\x22][^\\x27\\x22]+[\\x27\\x22];?/g,"").replace(/import\\\\s+[\\x27\\x22][^\\x27\\x22]+[\\x27\\x22];?/g,"");' +
            'code=code.replace(/export\\\\s+default\\\\s+function\\\\s+(\\\\w+)/g,"function $1");' +
            'code=code.replace(/export\\\\s+function\\\\s+(\\\\w+)/g,"function $1");' +
            'return code;}' +
            'var raw=' + safeSource + ';' +
            'var bodyReturn=raw.match(/return\\\\s*\\\\(([\\\\s\\\\S]*?)\\\\);/);' +
            'var fnMatch=raw.match(/function\\\\s+(\\\\w+)/);' +
            'var compName=fnMatch?fnMatch[1]:"App";' +
            'function rerender(){hookIdx=0;try{if(renderFn){rootEl.innerHTML="";var node=renderFn();if(node instanceof Node)rootEl.appendChild(node);}}catch(err){rootEl.innerHTML="<pre style=color:#b91c1c>"+String(err)+"</pre>";}}' +
            'var cleanJs=transpileJsx(raw);' +
            'if(!/h\\\\(/.test(cleanJs) && bodyReturn){' +
            'rootEl.innerHTML="<div style=\\"font-size:12px;color:#333;padding:8px;border:1px solid #ddd;border-radius:6px;\\"><strong>" + compName + "</strong> component preview<div style=\\"margin-top:8px\\">" + bodyReturn[1].replace(/className=/g,"class=").replace(/\\\\{([^{}]+)\\\\}/g,"[$1]") + "</div></div>";' +
            '} else { renderFn = new Function("h","useState","useEffect", cleanJs + "; return typeof " + compName + "!==\\"undefined\\"? " + compName + " : null;")(h,useState,useEffect); rerender(); }' +
            '})();<\\/script></body></html>';
        } else {
          srcdoc = htmlRaw.includes('<style') ? htmlRaw : ('<style>' + combinedCss + '</style>' + htmlRaw);
        }
        iframe.srcdoc = srcdoc;
        return;
      }

      // Library / Compiled / Backend Project Inspector & Live Runner
      iframe.classList.add('hidden');
      runtimeEl.classList.remove('hidden');
      if (modeLabel) modeLabel.textContent = 'Library & Runtime Execution Preview';
      if (runBtn) runBtn.textContent = 'Run Project';

      const activeTab = getActiveTab();
      const instructionsPath = allPaths.find(p => p.toLowerCase().endsWith('instructions.md'));
      const symsByFile = new Map();
      for (const s of state.workspaceSymbols || []) {
        if (!symsByFile.has(s.file)) symsByFile.set(s.file, []);
        symsByFile.get(s.file).push(s.name + ' (' + s.kind + ')');
      }

      const targetsHtml = (state.targets || []).length > 0
        ? state.targets.map(t =>
            '<div class="flex items-center justify-between gap-2 py-1.5 px-2.5 bg-canvas border border-hairline rounded">' +
              '<div class="min-w-0"><div class="font-mono text-[11px] text-main truncate">' + escapeHtml(t.name || t.id) + '</div>' +
              '<div class="text-[10px] text-sub truncate">' + escapeHtml(t.kind + ' · ' + (t.sources || []).join(', ')) + '</div></div>' +
              '<button onclick="runLivePreviewExecution(\\'' + escapeHtml(t.id) + '\\')" class="btn-secondary px-2 py-0.5 text-[11px] rounded shrink-0">Run</button>' +
            '</div>'
          ).join('')
        : '<div class="text-[11px] text-sub">No build targets configured yet. Open Build panel or click Run Project to run the active script.</div>';

      const moduleRows = Array.from(symsByFile.entries()).slice(0, 8).map(([file, syms]) =>
        '<div class="py-1.5 border-b border-hairline last:border-0">' +
          '<button onclick="openFile(\\'' + escapeHtml(file) + '\\')" class="font-mono text-[11px] text-main hover:underline">' + escapeHtml(file) + '</button>' +
          '<div class="text-[10px] text-sub truncate mt-0.5">' + escapeHtml(syms.slice(0, 6).join(', ')) + '</div>' +
        '</div>'
      ).join('') || '<div class="text-[11px] text-sub">Open or save source files to map exports and symbols.</div>';

      const existingOut = document.getElementById('live-preview-runtime-out')?.innerHTML || '<div class="text-sub">Click Run Project to execute the configured target or active file.</div>';

      runtimeEl.innerHTML =
        '<div class="space-y-1.5">' +
          '<div class="flex items-center justify-between text-[11px]">' +
            '<span class="font-medium text-main">' + escapeHtml(state.rootName) + '</span>' +
            '<span class="text-sub">' + allPaths.length + ' files · ' + (instructionsPath ? 'instructions.md active' : 'no instructions.md') + '</span>' +
          '</div>' +
          (activeTab ? '<div class="text-[11px] text-sub font-mono truncate">Active: ' + escapeHtml(activeTab.path) + '</div>' : '') +
        '</div>' +
        '<div class="space-y-1.5">' +
          '<div class="text-[11px] font-medium text-sub">Executable & Build Targets</div>' +
          '<div class="space-y-1.5">' + targetsHtml + '</div>' +
        '</div>' +
        '<div class="space-y-1.5">' +
          '<div class="text-[11px] font-medium text-sub">Live Execution Output</div>' +
          '<div id="live-preview-runtime-out" class="bg-canvas border border-hairline rounded p-2.5 font-mono text-[11px] space-y-1.5 overflow-x-auto">' + existingOut + '</div>' +
        '</div>' +
        '<div class="space-y-1.5">' +
          '<div class="text-[11px] font-medium text-sub">Module & Symbol Structure</div>' +
          '<div class="bg-canvas border border-hairline rounded px-2.5 py-1">' + moduleRows + '</div>' +
        '</div>';
    }

    async function runLivePreviewExecution(overrideTargetId) {
      const iframe = document.getElementById('live-preview-iframe');
      if (iframe && !iframe.classList.contains('hidden')) {
        await renderLivePreview();
        return;
      }
      const outEl = document.getElementById('live-preview-runtime-out');
      if (outEl) outEl.innerHTML = '<div class="text-sub">Running...</div>';

      if (state.mode !== 'workspace') {
        if (outEl) outEl.innerHTML = '<div class="text-error">Runtime execution requires a workspace folder.</div>';
        return;
      }

      const targetId = overrideTargetId || state.selectedTargetId;
      let resData = null;

      try {
        if (targetId || (state.targets && state.targets.length > 0)) {
          const res = await fetch('/api/build/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ root: state.rootName, targetId: targetId || state.targets[0].id })
          });
          resData = await readJsonSafe(res);
        } else {
          const tab = getActiveTab();
          const pyBin = (state.serverSettings && state.serverSettings.toolchain && state.serverSettings.toolchain.pythonBin) || 'python3';
          const nodeBin = (state.serverSettings && state.serverSettings.toolchain && state.serverSettings.toolchain.nodeBin) || 'node';
          let cmd = '';
          if (tab && tab.path.endsWith('.py')) cmd = pyBin + ' ' + JSON.stringify(tab.path);
          else if (tab && (tab.path.endsWith('.js') || tab.path.endsWith('.mjs'))) cmd = nodeBin + ' ' + JSON.stringify(tab.path);
          else if (tab && tab.path.endsWith('.cpp')) {
            const cppBin = (state.serverSettings && state.serverSettings.toolchain && state.serverSettings.toolchain.cppCompiler) || 'g++';
            cmd = cppBin + ' -std=c++17 ' + JSON.stringify(tab.path) + ' -o /tmp/veriq_prev_out && /tmp/veriq_prev_out';
          }
          if (!cmd) {
            if (outEl) outEl.innerHTML = '<div class="text-sub">Open a runnable .cpp, .py, or .js file or configure a Build Target.</div>';
            return;
          }
          const res = await fetch('/api/terminal/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ root: state.rootName, command: cmd, sessionId: state.terminalSessionId + '-preview' })
          });
          resData = await readJsonSafe(res);
        }

        if (outEl && resData) {
          const color = resData.ok ? 'var(--sev-ok)' : 'var(--sev-critical)';
          outEl.innerHTML =
            '<div class="flex items-center justify-between"><span>$ ' + escapeHtml(resData.command || '') + '</span><span style="color:' + color + '">exit ' + Number(resData.exitCode || 0) + '</span></div>' +
            (resData.stdout ? '<pre class="whitespace-pre-wrap text-main">' + escapeHtml(resData.stdout) + '</pre>' : '') +
            (resData.stderr ? '<pre class="whitespace-pre-wrap text-error">' + escapeHtml(resData.stderr) + '</pre>' : '') +
            (!resData.stdout && !resData.stderr ? '<div class="text-sub">(no output)</div>' : '');
        }
      } catch (err) {
        if (outEl) outEl.innerHTML = '<div class="text-error">' + escapeHtml(String(err)) + '</div>';
      }
    }

    async function requestProjectDescriptionPayload(saveToWorkspace) {
      const fnInput = document.getElementById('desc-filename');
      const fileName = ((fnInput && fnInput.value) || 'PROJECT_DESCRIPTION.md').trim();
      const body = {
        modelId: state.selectedModelId || 'mock-default',
        saveToWorkspace,
        fileName,
      };
      if (state.mode === 'workspace') {
        body.root = state.rootName;
      } else {
        const filesObj = {};
        for (const [k, v] of state.localFiles.entries()) filesObj[k] = v;
        for (const tab of state.openTabs) filesObj[tab.path] = tab.content;
        body.files = filesObj;
        body.rootName = state.rootName;
      }
      const res = await fetch('/api/project/description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || 'Failed to generate project description');
      return data;
    }

    async function makeProjectDescription(fromSettings = false) {
      const topBtn = document.getElementById('make-desc-btn');
      const statusEl = document.getElementById('desc-export-status');
      if (topBtn) { topBtn.disabled = true; topBtn.textContent = 'Generating...'; }
      if (statusEl) statusEl.textContent = 'Analyzing project architecture and generating Markdown...';

      try {
        const data = await requestProjectDescriptionPayload(true);
        const relPath = data.path || 'PROJECT_DESCRIPTION.md';
        if (state.mode === 'local') {
          state.localFiles.set(relPath, data.markdown || '');
          rebuildLocalTree();
        } else {
          await refreshTree();
        }
        await openFile(relPath);
        if (fromSettings) closeSettingsModal();
        const genBy = (data.report && data.report.generated_by)
          ? (data.report.generated_by.agentName + ' (' + data.report.generated_by.modelId + ')')
          : getActiveModelLabel();
        if (statusEl) statusEl.textContent = 'Saved ' + relPath + ' (generated by ' + genBy + ').';
        logOutput('Generated project description (' + genBy + '): ' + relPath);
        showToast('Saved ' + relPath, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (statusEl) statusEl.textContent = 'Error: ' + msg;
        logOutput('Make description failed: ' + msg);
        showToast('Description failed: ' + msg, 'error');
      } finally {
        if (topBtn) { topBtn.disabled = false; topBtn.textContent = 'Make a Description'; }
      }
    }

    async function exportProjectDescription() {
      const statusEl = document.getElementById('desc-export-status');
      if (statusEl) statusEl.textContent = 'Generating description for export...';
      try {
        const data = await requestProjectDescriptionPayload(false);
        const fileName = data.path || 'PROJECT_DESCRIPTION.md';
        const blob = new Blob([data.markdown || ''], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        const genBy = (data.report && data.report.generated_by)
          ? (data.report.generated_by.agentName + ' (' + data.report.generated_by.modelId + ')')
          : getActiveModelLabel();
        if (statusEl) statusEl.textContent = 'Exported ' + fileName + ' (generated by ' + genBy + ').';
        logOutput('Exported project description (' + genBy + '): ' + fileName);
      } catch (err) {
        if (statusEl) statusEl.textContent = 'Export error: ' + String(err);
        logOutput('Export description failed: ' + String(err));
      }
    }

    async function persistTabToDisk(tab) {
      if (!tab) return { ok: false, error: 'No active tab' };
      if (state.mode === 'workspace') {
        const res = await fetch('/api/fs/file', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ root: state.rootName, path: tab.path, content: tab.content })
        });
        if (!res.ok) {
          const errData = await readJsonSafe(res).catch(() => ({}));
          return { ok: false, error: errData.error || ('HTTP ' + res.status) };
        }
      } else {
        state.localFiles.set(tab.path, tab.content);
        const handle = state.localHandles.get(tab.path);
        if (handle && handle.createWritable) {
          const writable = await handle.createWritable();
          await writable.write(tab.content);
          await writable.close();
        }
      }
      tab.savedContent = tab.content;
      tab.dirty = false;
      state.liveSuggestionsByFile.delete(tab.path);
      await refreshWorkspaceSymbols();
      return { ok: true };
    }

    async function applySuggestedFix(finding) {
      await openFile(finding.file, finding.line_start);
      const tab = state.openTabs.find(t => t.path === finding.file) || getActiveTab();
      if (!tab || tab.path !== finding.file || !finding.suggested_fix) return;
      if (tab.model && state.monacoApi) {
        const lineCount = tab.model.getLineCount();
        const start = Math.max(1, Math.min(lineCount, Number(finding.line_start || 1)));
        const end = Math.max(start, Math.min(lineCount, Number(finding.line_end || start)));
        tab.model.pushEditOperations([], [{
          range: new state.monacoApi.Range(start, 1, end, tab.model.getLineMaxColumn(end)),
          text: finding.suggested_fix
        }], () => null);
        tab.content = tab.model.getValue();
      } else {
        const lines = tab.content.split(/\\r?\\n/);
        const sIdx = Math.max(0, Math.min(lines.length - 1, Number(finding.line_start || 1) - 1));
        const eIdx = Math.max(sIdx, Math.min(lines.length - 1, Number(finding.line_end || sIdx + 1) - 1));
        lines.splice(sIdx, eIdx - sIdx + 1, ...finding.suggested_fix.split(/\\r?\\n/));
        tab.content = lines.join('\\n');
      }
      const saved = await persistTabToDisk(tab);
      if (!saved.ok) tab.dirty = tab.content !== tab.savedContent;
      renderTabs();
      renderTree();
      syncMonacoMarkers();
      renderFindings();
      updateStatusFooter();
      if (state.inspectorTab === 'preview') renderLivePreview();
      if (saved.ok) logOutput('Applied suggestion and saved ' + tab.path);
    }

    async function askAiToFixFinding(finding, btnEl) {
      const fKey = getFindingKey(finding);
      const targetLine = Math.max(1, Number(finding.line_start || 1));
      const targetEnd = Math.max(targetLine, Number(finding.line_end || targetLine));

      await openFile(finding.file, targetLine);
      const tab = state.openTabs.find(t => t.path === finding.file) || getActiveTab();
      if (!tab || tab.path !== finding.file) return;

      if (tab.model && state.monacoEditor && state.monacoApi) {
        const lineCount = tab.model.getLineCount();
        const s = Math.min(lineCount, targetLine);
        const e = Math.min(lineCount, targetEnd);
        state.monacoEditor.revealLineInCenter(s);
        state.monacoEditor.setSelection(new state.monacoApi.Range(s, 1, e, tab.model.getLineMaxColumn(e)));
        state.monacoEditor.focus();
      }

      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = 'Fixing file...';
      }
      state.fixErrors.delete(fKey);
      const activeLabel = getActiveModelLabel();
      logOutput('Asking ' + activeLabel + ' to fix ' + finding.file + ':' + targetLine + '...');

      try {
        const res = await fetch('/api/review/fix', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            root: state.mode === 'workspace' ? state.rootName : undefined,
            file: finding.file,
            content: tab.content,
            lineStart: targetLine,
            lineEnd: targetEnd,
            finding: {
              title: finding.title,
              explanation: finding.explanation,
              category: finding.category,
              severity: finding.severity,
              suggested_fix: finding.suggested_fix || ''
            },
            modelId: state.selectedModelId || 'mock-default'
          })
        });
        const data = await readJsonSafe(res);
        if (!res.ok || !data.ok) {
          const errMsg = data.error || ('HTTP ' + res.status);
          state.fixErrors.set(fKey, errMsg);
          logOutput('Ask AI to Fix failed [' + activeLabel + ']: ' + errMsg);
          showToast('Fix failed: ' + errMsg, 'error');
          renderFindings();
          return;
        }

        const genBy = data.generated_by
          ? (data.generated_by.agentName + ' (' + data.generated_by.modelId + ')')
          : activeLabel;
        const start = Math.max(1, Number(data.startLine || targetLine));
        const end = Math.max(start, Number(data.endLine || start));
        const insertedLineCount = String(data.replacementCode || '').split(/\\r?\\n/).length;
        const newEnd = start + Math.max(0, insertedLineCount - 1);
        const lineSpan = newEnd > start ? (start + '-' + newEnd) : String(start);

        state.fixedFindings.set(fKey, {
          by: genBy,
          explanation: data.explanation || 'Applied fix.',
          lines: lineSpan,
        });

        if (tab.model && state.monacoApi) {
          const lineCount = tab.model.getLineCount();
          const cStart = Math.max(1, Math.min(lineCount, start));
          const cEnd = Math.max(cStart, Math.min(lineCount, end));
          tab.model.pushEditOperations([], [{
            range: new state.monacoApi.Range(cStart, 1, cEnd, tab.model.getLineMaxColumn(cEnd)),
            text: data.replacementCode
          }], () => null);
          tab.content = tab.model.getValue();
          if (state.monacoEditor) {
            const hlEnd = Math.min(tab.model.getLineCount(), cStart + Math.max(0, insertedLineCount - 1));
            state.monacoEditor.revealLineInCenter(cStart);
            state.monacoEditor.setSelection(new state.monacoApi.Range(cStart, 1, hlEnd, tab.model.getLineMaxColumn(hlEnd)));
            state.monacoEditor.focus();
          }
        } else {
          const lines = tab.content.split(/\\r?\\n/);
          const sIdx = Math.max(0, Math.min(lines.length - 1, start - 1));
          const eIdx = Math.max(sIdx, Math.min(lines.length - 1, end - 1));
          lines.splice(sIdx, eIdx - sIdx + 1, ...String(data.replacementCode || '').split(/\\r?\\n/));
          tab.content = lines.join('\\n');
        }

        const saveResult = await persistTabToDisk(tab);
        if (!saveResult.ok) {
          tab.dirty = tab.content !== tab.savedContent;
          state.fixErrors.set(fKey, 'Edited in editor, but saving file failed: ' + saveResult.error);
          logOutput('Fixed in editor, save failed [' + finding.file + ']: ' + saveResult.error);
          showToast('Fixed in editor, save failed: ' + saveResult.error, 'error');
        } else {
          logOutput('Fixed & saved ' + finding.file + ' (Ln ' + lineSpan + ') [' + genBy + '] — ' + (data.explanation || 'Updated.'));
          showToast('Fixed & saved ' + finding.file, 'success');
        }

        renderTabs();
        renderTree();
        syncMonacoMarkers();
        renderFindings();
        updateStatusFooter();
        if (state.inspectorTab === 'preview') renderLivePreview();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        state.fixErrors.set(fKey, msg);
        logOutput('Ask AI to Fix error: ' + msg);
        showToast('Fix failed: ' + msg, 'error');
        renderFindings();
      }
    }

    function renderSummary() {
      const report = state.report || {};
      const triage = report.triage || {};
      const genEl = document.getElementById('summary-generated-by');
      if (genEl) {
        if (report.generated_by) {
          const g = report.generated_by;
          genEl.textContent = g.agentName + ' · ' + g.providerType + ' (' + g.modelId + ')';
        } else {
          genEl.textContent = getActiveModelLabel();
        }
      }
      const risk = (triage.risk_level || 'low').toLowerCase();
      const riskStyle = risk === 'critical' || risk === 'high' ? 'var(--sev-critical)' : risk === 'medium' ? 'var(--sev-medium)' : 'var(--sev-ok)';
      const riskEl = document.getElementById('summary-risk');
      riskEl.style.color = riskStyle;
      riskEl.textContent = risk;

      const reasonEl = document.getElementById('summary-reason');
      reasonEl.textContent = state.reviewError ? state.reviewError : (triage.reason || '');
      reasonEl.style.color = state.reviewError ? 'var(--sev-critical)' : '';
      document.getElementById('summary-files').textContent = String(report.scanned_files_count || 0);
      document.getElementById('summary-tokens').textContent = '~' + Number(report.total_estimated_tokens || 0).toLocaleString();
      document.getElementById('summary-duration').textContent = (report.duration_seconds || 0) + 's';
      document.getElementById('summary-explain').textContent = triage.plain_english_summary || (state.reviewing ? 'Review in progress...' : 'Review completed.');

      const cohortsEl = document.getElementById('summary-cohorts');
      cohortsEl.innerHTML = '';
      for (const c of triage.cohorts || []) {
        const block = document.createElement('div');
        block.className = 'p-2.5 border border-hairline rounded bg-canvas space-y-1.5';
        block.innerHTML = \`
          <div class="font-medium text-main">\${escapeHtml(c.name)}</div>
          <div class="text-sub">\${escapeHtml(c.description)}</div>
          <div class="cohort-files flex flex-wrap gap-2 pt-0.5 font-mono text-[11px] text-main"></div>
        \`;
        const filesBox = block.querySelector('.cohort-files');
        for (const fp of c.files || []) {
          const btn = document.createElement('button');
          btn.className = 'hover:underline';
          btn.textContent = fp;
          btn.onclick = () => openFile(fp);
          filesBox.appendChild(btn);
        }
        cohortsEl.appendChild(block);
      }
    }

    // Inline Create, Rename & Delete
    function promptInlineCreate(mode) {
      setSidebarView('explorer');
      state.inlineCreateMode = mode;
      const box = document.getElementById('inline-create-box');
      const label = document.getElementById('inline-create-label');
      const input = document.getElementById('inline-create-input');
      label.textContent = mode === 'folder' ? 'New folder path' : 'New file path';
      input.placeholder = mode === 'folder' ? 'e.g. include' : 'e.g. src/helper.cpp';
      input.value = '';
      box.classList.remove('hidden');
      input.focus();
    }

    function cancelInlineCreate() {
      state.inlineCreateMode = null;
      document.getElementById('inline-create-box').classList.add('hidden');
    }

    document.getElementById('inline-create-input').addEventListener('keydown', async (e) => {
      if (e.key === 'Escape') { cancelInlineCreate(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const relPath = e.target.value.trim().replace(/^\\/+|\\/+$/g, '');
      if (!relPath) return;
      const mode = state.inlineCreateMode;
      cancelInlineCreate();

      if (state.mode === 'workspace') {
        const endpoint = mode === 'folder' ? '/api/fs/folder' : '/api/fs/file';
        const body = mode === 'folder' ? { root: state.rootName, path: relPath } : { root: state.rootName, path: relPath, content: '' };
        try {
          const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          const data = await readJsonSafe(res);
          if (!res.ok) {
            const msg = data.error || ('Failed to create ' + mode + ' (HTTP ' + res.status + ')');
            logOutput(msg);
            showToast(msg, 'error');
            return;
          }
          await refreshTree();
          if (mode === 'file') await openFile(relPath);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          logOutput('Create failed: ' + msg);
          showToast(msg, 'error');
        }
      } else if (mode === 'file') {
        state.localFiles.set(relPath, '');
        if (state.localRootHandle) {
          try {
            const parts = relPath.split('/');
            let dir = state.localRootHandle;
            for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i], { create: true });
            const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
            state.localHandles.set(relPath, fh);
          } catch {}
        }
        rebuildLocalTree();
        await refreshWorkspaceSymbols();
        renderTree();
        await openFile(relPath);
      }
    });

    async function commitRename(oldPath, newPath) {
      state.renamingPath = null;
      if (!newPath || oldPath === newPath) { renderTree(); return; }
      if (state.mode === 'workspace') {
        try {
          const res = await fetch('/api/fs/rename', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ root: state.rootName, oldPath, newPath }) });
          const data = await readJsonSafe(res);
          if (res.ok) {
            const tab = state.openTabs.find(t => t.path === oldPath);
            if (tab) tab.path = newPath;
            if (state.activeFile === oldPath) state.activeFile = newPath;
            await refreshTree();
            renderTabs();
          } else {
            const msg = data.error || ('Rename failed (HTTP ' + res.status + ')');
            logOutput(msg);
            showToast(msg, 'error');
            renderTree();
          }
        } catch (err) {
          const msg = 'Rename failed: ' + (err instanceof Error ? err.message : String(err));
          logOutput(msg);
          showToast(msg, 'error');
          renderTree();
        }
      } else if (state.localFiles.has(oldPath)) {
        const content = state.localFiles.get(oldPath);
        state.localFiles.delete(oldPath);
        state.localFiles.set(newPath, content);
        const tab = state.openTabs.find(t => t.path === oldPath);
        if (tab) tab.path = newPath;
        if (state.activeFile === oldPath) state.activeFile = newPath;
        rebuildLocalTree();
        renderTree();
        renderTabs();
      }
    }

    function openDeleteModal(entryPath) {
      state.pendingDeletePath = entryPath;
      document.getElementById('delete-target-name').textContent = entryPath;
      document.getElementById('delete-modal').classList.remove('hidden');
    }

    function closeDeleteModal() {
      state.pendingDeletePath = null;
      document.getElementById('delete-modal').classList.add('hidden');
    }

    async function confirmDeleteEntry() {
      const target = state.pendingDeletePath;
      closeDeleteModal();
      if (!target) return;
      if (state.mode === 'workspace') {
        try {
          const res = await fetch('/api/fs/entry', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ root: state.rootName, path: target }) });
          const data = await readJsonSafe(res);
          if (!res.ok) {
            const msg = data.error || ('Delete failed (HTTP ' + res.status + ')');
            logOutput(msg);
            showToast(msg, 'error');
            return;
          }
          closeTab(target);
          await refreshTree();
        } catch (err) {
          const msg = 'Delete failed: ' + (err instanceof Error ? err.message : String(err));
          logOutput(msg);
          showToast(msg, 'error');
        }
      } else {
        for (const k of Array.from(state.localFiles.keys())) {
          if (k === target || k.startsWith(target + '/')) { state.localFiles.delete(k); closeTab(k); }
        }
        rebuildLocalTree();
        renderTree();
      }
    }

    // Open / New Project Modal
    function setFolderModalTab(tab) {
      document.getElementById('fmpane-open').classList.toggle('hidden', tab !== 'open');
      document.getElementById('fmpane-scaffold').classList.toggle('hidden', tab !== 'scaffold');
      document.getElementById('fmtab-open').className = tab === 'open' ? 'px-2.5 py-1 text-xs font-medium rounded bg-active-item text-main' : 'px-2.5 py-1 text-xs font-medium rounded text-sub hover:text-main';
      document.getElementById('fmtab-scaffold').className = tab === 'scaffold' ? 'px-2.5 py-1 text-xs font-medium rounded bg-active-item text-main' : 'px-2.5 py-1 text-xs font-medium rounded text-sub hover:text-main';
    }

    function selectProjectTemplate(tpl) {
      state.selectedTemplate = tpl;
      ['cpp', 'python', 'react'].forEach(k => {
        document.getElementById('tpl-' + k).className = k === tpl
          ? 'p-3 text-left border border-[var(--accent-line)] rounded bg-active-item space-y-1'
          : 'p-3 text-left border border-hairline rounded bg-canvas hover-item space-y-1';
      });
    }

    function renderDiskEntriesIntoList(listEl, browseData) {
      listEl.innerHTML = '';
      const folders = browseData.folders || [];
      const files = browseData.files || [];
      if (folders.length === 0 && files.length === 0) {
        listEl.innerHTML = '<div class="px-3 py-2 text-xs text-muted-ink">No subdirectories or files here. Click Open above to open this directory.</div>';
        return;
      }
      for (const item of folders) {
        const row = document.createElement('div');
        row.className = 'px-3 py-1.5 flex items-center justify-between gap-2 hover-item transition-colors';
        const enterBtn = document.createElement('button');
        enterBtn.className = 'flex items-center gap-2 text-left font-mono text-xs text-main truncate flex-1 min-w-0';
        enterBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" class="shrink-0 text-sub"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg><span class="truncate">' + escapeHtml(item.name) + '</span>';
        enterBtn.onclick = () => browseDiskDirectory(item.path);

        const openBtn = document.createElement('button');
        openBtn.className = 'btn-secondary px-2 py-0.5 text-[11px] rounded shrink-0';
        openBtn.textContent = 'Open';
        openBtn.onclick = async () => {
          closeFolderModal();
          await loadWorkspaceTree(item.key);
          await runWorkspaceReview();
        };

        row.appendChild(enterBtn);
        row.appendChild(openBtn);
        listEl.appendChild(row);
      }
      for (const f of files) {
        const row = document.createElement('div');
        row.className = 'px-3 py-1.5 flex items-center justify-between gap-2 hover-item transition-colors';
        const fileBtn = document.createElement('button');
        fileBtn.className = 'flex items-center gap-2 text-left font-mono text-xs text-sub hover:text-main truncate flex-1 min-w-0';
        fileBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" class="shrink-0 text-muted-ink"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg><span class="truncate">' + escapeHtml(f.name) + '</span>';
        const openSingleFile = async () => {
          closeFolderModal();
          await loadWorkspaceTree(f.rootKey, false);
          await openFile(f.filePath);
          await runWorkspaceReview();
        };
        fileBtn.onclick = openSingleFile;

        const openBtn = document.createElement('button');
        openBtn.className = 'btn-secondary px-2 py-0.5 text-[11px] rounded shrink-0';
        openBtn.textContent = 'Edit File';
        openBtn.onclick = openSingleFile;

        row.appendChild(fileBtn);
        row.appendChild(openBtn);
        listEl.appendChild(row);
      }
    }

    async function browseDiskDirectory(dirPath = '') {
      const listEl = document.getElementById('disk-folders-list');
      const errEl = document.getElementById('folder-open-error');
      const pathInput = document.getElementById('disk-path-input');
      if (errEl) errEl.classList.add('hidden');
      if (listEl) listEl.innerHTML = '<div class="px-3 py-2 text-xs text-sub">Loading directories...</div>';
      try {
        const q = dirPath ? ('?dir=' + encodeURIComponent(dirPath)) : '';
        const res = await fetch('/api/fs/browse' + q);
        const data = await readJsonSafe(res);
        if (!res.ok) {
          if (listEl) listEl.innerHTML = '';
          if (errEl) { errEl.textContent = data.error || 'Could not browse directory'; errEl.classList.remove('hidden'); }
          return;
        }
        state.browseDirMeta = data;
        if (pathInput && data.currentDir) pathInput.value = data.currentDir;
        const upBtn = document.getElementById('browse-up-btn');
        if (upBtn) upBtn.disabled = !data.parentDir;
        renderDiskEntriesIntoList(listEl, data);
      } catch (err) {
        if (listEl) listEl.innerHTML = '';
        if (errEl) { errEl.textContent = err instanceof Error ? err.message : String(err); errEl.classList.remove('hidden'); }
      }
    }

    function browseDiskUp() {
      if (state.browseDirMeta && state.browseDirMeta.parentDir) {
        browseDiskDirectory(state.browseDirMeta.parentDir);
      }
    }

    function browseDiskQuick(where) {
      if (!state.browseDirMeta) { browseDiskDirectory(''); return; }
      if (where === 'home' && state.browseDirMeta.homeDir) browseDiskDirectory(state.browseDirMeta.homeDir);
      else if (where === 'workspace' && state.browseDirMeta.workspaceRoot) browseDiskDirectory(state.browseDirMeta.workspaceRoot);
    }

    function browseEnteredPath() {
      const val = document.getElementById('disk-path-input').value.trim();
      browseDiskDirectory(val);
    }

    async function openWorkspacePathDirect(targetPath) {
      const target = String(targetPath || '').trim();
      if (!target) return;
      const errEl = document.getElementById('folder-open-error');
      if (errEl) errEl.classList.add('hidden');
      try {
        const res = await fetch('/api/fs/open-path', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: target })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          if (errEl) {
            errEl.textContent = data.error || ('Could not open path (HTTP ' + res.status + ')');
            errEl.classList.remove('hidden');
          }
          return;
        }
        closeFolderModal();
        await loadWorkspaceTree(data.root, !data.file);
        if (data.file) await openFile(data.file);
        await runWorkspaceReview();
      } catch (err) {
        document.getElementById('folder-modal').classList.remove('hidden');
        if (errEl) {
          errEl.textContent = err instanceof Error ? err.message : String(err);
          errEl.classList.remove('hidden');
        }
      }
    }
    window.openWorkspacePathDirect = openWorkspacePathDirect;

    async function openEnteredDiskPath() {
      const errEl = document.getElementById('folder-open-error');
      errEl.classList.add('hidden');
      const target = document.getElementById('disk-path-input').value.trim();
      if (!target) {
        errEl.textContent = 'Enter a folder or file path on disk.';
        errEl.classList.remove('hidden');
        return;
      }
      await openWorkspacePathDirect(target);
    }

    document.getElementById('disk-path-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        browseEnteredPath();
      }
    });

    async function openFolderModal(initialTab = 'open') {
      const errEl = document.getElementById('folder-modal-error');
      const openErrEl = document.getElementById('folder-open-error');
      errEl.classList.add('hidden');
      if (openErrEl) openErrEl.classList.add('hidden');
      document.getElementById('folder-modal').classList.remove('hidden');
      setFolderModalTab(initialTab);
      const listEl = document.getElementById('workspace-folders-list');
      listEl.innerHTML = '<div class="px-3 py-2 text-xs text-sub">Loading folders...</div>';
      try {
        const isAbsRoot = state.rootName && (state.rootName.startsWith('/') || /^[A-Za-z]:[\\\\/]/.test(state.rootName));
        const [wsRes, browseRes] = await Promise.all([
          fetch('/api/workspace/folders'),
          fetch('/api/fs/browse' + (isAbsRoot ? ('?dir=' + encodeURIComponent(state.rootName)) : ''))
        ]);
        const wsData = await readJsonSafe(wsRes);
        const browseData = await readJsonSafe(browseRes);
        listEl.innerHTML = '';

        const items = [];
        const seenKeys = new Set();
        for (const r of (browseData.recentFolders || [])) {
          if (!seenKeys.has(r.key)) {
            seenKeys.add(r.key);
            items.push({ key: r.key, label: r.name, sub: r.fullPath, tag: 'Recent' });
          }
        }
        for (const folder of (wsData.folders || [])) {
          if (!seenKeys.has(folder)) {
            seenKeys.add(folder);
            items.push({ key: folder, label: folder, sub: 'Workspace project', tag: '' });
          }
        }

        for (const item of items) {
          const btn = document.createElement('button');
          const active = state.mode === 'workspace' && state.rootName === item.key;
          btn.className = 'w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover-item transition-colors ' + (active ? 'bg-active-item text-main' : 'text-sub');
          btn.innerHTML = \`
            <div class="min-w-0">
              <div class="font-mono truncate text-main">\${escapeHtml(item.label)}</div>
              <div class="text-[10px] font-mono text-muted-ink truncate">\${escapeHtml(item.sub)}</div>
            </div>
            <span class="text-[11px] shrink-0">\${active ? 'Active' : (item.tag || 'Open')}</span>
          \`;
          btn.onclick = async () => {
            closeFolderModal();
            await loadWorkspaceTree(item.key);
            await runWorkspaceReview();
          };
          listEl.appendChild(btn);
        }

        if (browseRes.ok) {
          state.browseDirMeta = browseData;
          const pathInput = document.getElementById('disk-path-input');
          if (pathInput && browseData.currentDir) pathInput.value = browseData.currentDir;
          const upBtn = document.getElementById('browse-up-btn');
          if (upBtn) upBtn.disabled = !browseData.parentDir;
          const diskEl = document.getElementById('disk-folders-list');
          renderDiskEntriesIntoList(diskEl, browseData);
        }
      } catch (err) {
        listEl.innerHTML = '';
        if (openErrEl) {
          openErrEl.textContent = err instanceof Error ? err.message : String(err);
          openErrEl.classList.remove('hidden');
        }
      }
    }

    function closeFolderModal() {
      document.getElementById('folder-modal').classList.add('hidden');
    }

    async function createAndOpenWorkspaceFolder() {
      const errEl = document.getElementById('folder-open-error') || document.getElementById('folder-modal-error');
      errEl.classList.add('hidden');
      const input = document.getElementById('new-workspace-folder-input');
      const name = input.value.trim();
      if (!name) return;
      try {
        const res = await fetch('/api/workspace/folders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
        const data = await readJsonSafe(res).catch(() => ({}));
        if (!res.ok) {
          errEl.textContent = data.error || 'Failed to create folder';
          errEl.classList.remove('hidden');
          return;
        }
        input.value = '';
        closeFolderModal();
        await loadWorkspaceTree(name);
        await runWorkspaceReview();
      } catch (err) {
        errEl.textContent = String(err);
        errEl.classList.remove('hidden');
      }
    }

    async function createScaffoldedProject() {
      const errEl = document.getElementById('folder-modal-error');
      errEl.classList.add('hidden');
      const name = document.getElementById('scaffold-name').value.trim();
      if (!name) { errEl.textContent = 'Enter a project folder name.'; errEl.classList.remove('hidden'); return; }
      try {
        const res = await fetch('/api/workspace/scaffold', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, template: state.selectedTemplate })
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          errEl.textContent = data.error || 'Failed to create project';
          errEl.classList.remove('hidden');
          return;
        }
        document.getElementById('scaffold-name').value = '';
        closeFolderModal();
        await loadWorkspaceTree(name, false);
        state.expandedFolders.add('src');
        if (state.selectedTemplate === 'cpp') {
          state.expandedFolders.add('include');
          renderTree();
          await openFile('src/main.cpp');
        } else if (state.selectedTemplate === 'python') {
          state.expandedFolders.add('tests');
          renderTree();
          await openFile('src/main.py');
        } else {
          renderTree();
          await openFile('src/App.jsx');
        }
        await runWorkspaceReview();
        logOutput('Scaffolded ' + state.selectedTemplate + ' project: ' + name);
      } catch (err) {
        errEl.textContent = String(err);
        errEl.classList.remove('hidden');
      }
    }

    async function openLocalComputerFolder() {
      const errEl = document.getElementById('folder-open-error');
      if (errEl) errEl.classList.add('hidden');
      if (window.veriqDesktop && window.veriqDesktop.isElectron && typeof window.veriqDesktop.openNativeFolderDialog === 'function') {
        const chosen = await window.veriqDesktop.openNativeFolderDialog();
        if (chosen) await openWorkspacePathDirect(chosen);
        return;
      }
      if (typeof window.showDirectoryPicker !== 'function') {
        if (errEl) {
          errEl.textContent = 'Direct browser folder handle API is unavailable in this browser. Enter or browse your folder path above to edit files directly on disk.';
          errEl.classList.remove('hidden');
        }
        return;
      }
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        state.mode = 'local';
        state.rootName = dirHandle.name || 'local-folder';
        state.displayRootName = state.rootName;
        state.localRootHandle = dirHandle;
        state.localHandles.clear();
        state.localFiles.clear();

        const readDir = async (handle, prefix) => {
          for await (const [name, entry] of handle.entries()) {
            if (name.startsWith('.') || IGNORE_NAMES.has(name)) continue;
            const rel = prefix ? prefix + '/' + name : name;
            if (entry.kind === 'directory') await readDir(entry, rel);
            else if (entry.kind === 'file') {
              const file = await entry.getFile();
              if (file.size <= 500 * 1024) {
                state.localFiles.set(rel, await file.text());
                state.localHandles.set(rel, entry);
              }
            }
          }
        };
        await readDir(dirHandle, '');
        finalizeLocalFolderLoad();
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        if (errEl) {
          errEl.textContent = 'Browser directory handle is blocked in embedded frames. Use the Direct Disk Browser path above to work directly on files without uploading.';
          errEl.classList.remove('hidden');
        }
      }
    }

    async function finalizeLocalFolderLoad() {
      closeFolderModal();
      resetReportForPendingReview(state.rootName);
      for (const tab of state.openTabs) if (tab.model) tab.model.dispose();
      state.openTabs = [];
      state.activeFile = null;
      state.liveSuggestionsByFile.clear();
      document.getElementById('explorer-title').textContent = state.rootName;
      document.getElementById('breadcrumb-folder').textContent = state.rootName;
      await refreshTerminalPrompt();

      rebuildLocalTree();
      await Promise.all([refreshWorkspaceSymbols(), refreshBuildTargets()]);
      renderTree();
      const first = findFirstFile(state.tree);
      if (first) await openFile(first);
      else renderEditorView();
      if (state.inspectorTab === 'preview') renderLivePreview();
      await runWorkspaceReview();
    }

    function isPwaStandalone() {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    }

    function updateInstallAppButton() {
      const btn = document.getElementById('pwa-install-btn');
      if (!btn) return;
      if (isPwaStandalone()) {
        btn.classList.add('hidden');
        return;
      }
      btn.classList.remove('hidden');
      btn.textContent = state.deferredInstallPrompt ? 'Install App' : 'Get App';
    }

    async function triggerPwaInstall() {
      if (state.deferredInstallPrompt) {
        const promptEvt = state.deferredInstallPrompt;
        state.deferredInstallPrompt = null;
        promptEvt.prompt();
        try {
          const choice = await promptEvt.userChoice;
          logOutput('App install prompt: ' + (choice && choice.outcome ? choice.outcome : 'closed'));
        } catch {}
        updateInstallAppButton();
        return;
      }
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const inIframe = window.self !== window.top;
      const guideEl = document.getElementById('install-guide-text');
      const urlEl = document.getElementById('install-app-url');
      if (urlEl) urlEl.textContent = window.location.origin;
      if (guideEl) {
        if (isIos) {
          guideEl.textContent = 'On iOS Safari: tap the Share button at the bottom of Safari and choose "Add to Home Screen" to install Veriq as a standalone app.';
        } else if (inIframe) {
          guideEl.textContent = 'You are viewing Veriq inside an embedded preview frame. Open ' + window.location.origin + ' (or http://localhost:3000 when running locally) directly in Chrome or Edge, then click the Install icon in the browser address bar to install Veriq as a desktop window.';
        } else {
          guideEl.textContent = 'In Chrome or Edge: click the Install App icon on the right side of your address bar (or browser menu -> Cast, save, and share -> Install page as app) to run Veriq in its own desktop window.';
        }
      }
      document.getElementById('install-app-modal').classList.remove('hidden');
    }

    function closeInstallAppModal() {
      document.getElementById('install-app-modal').classList.add('hidden');
    }

    async function copyInstallUrl() {
      const btn = document.getElementById('copy-install-url-btn');
      try {
        await navigator.clipboard.writeText(window.location.origin);
        if (btn) { btn.textContent = 'Copied!'; setTimeout(() => { btn.textContent = 'Copy App URL'; }, 1500); }
      } catch {}
    }

    async function copyDesktopLaunchCmd() {
      const btn = document.getElementById('copy-desktop-cmd-btn');
      const cmd = 'google-chrome --app=' + window.location.origin;
      try {
        await navigator.clipboard.writeText(cmd);
        if (btn) { btn.textContent = 'Copied!'; setTimeout(() => { btn.textContent = 'Copy Chrome App Command'; }, 1500); }
      } catch {}
    }

    function updateOfflineBanner() {
      const banner = document.getElementById('offline-banner');
      if (banner) banner.classList.toggle('hidden', navigator.onLine !== false);
    }

    function initPwaLifecycle() {
      updateInstallAppButton();
      updateOfflineBanner();
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        state.deferredInstallPrompt = e;
        updateInstallAppButton();
      });
      window.addEventListener('appinstalled', () => {
        state.deferredInstallPrompt = null;
        updateInstallAppButton();
        closeInstallAppModal();
        logOutput('Veriq installed as standalone app.');
      });
      window.addEventListener('online', updateOfflineBanner);
      window.addEventListener('offline', updateOfflineBanner);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      }
    }

    function downloadMarkdownReport() {
      if (state.mode === 'workspace') {
        const a = document.createElement('a');
        a.href = '/api/report.md?root=' + encodeURIComponent(state.rootName || 'demo_repo');
        a.download = 'veriq-report.md';
        a.click();
        return;
      }
      const r = state.report || {};
      const lines = [
        '# Veriq Code Review Report',
        '',
        '**Target:** \`' + (r.repo_path || state.rootName) + '\`',
        '**Overall Risk:** ' + ((r.triage && r.triage.risk_level) || 'low').toUpperCase(),
        '',
        '## Findings',
        ...(r.findings || []).map((f, i) => (i + 1) + '. [' + f.severity.toUpperCase() + '] ' + f.title + ' (' + f.file + ':' + f.line_start + ')')
      ];
      const blob = new Blob([lines.join('\\n')], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'veriq-report.md';
      a.click();
      URL.revokeObjectURL(url);
    }

    // Global Configurable VS Code Shortcuts Listener
    document.addEventListener('keydown', (e) => {
      if (state.recordingShortcutKey) {
        e.preventDefault();
        if (e.key === 'Escape') {
          state.recordingShortcutKey = null;
          renderShortcutsTable();
          return;
        }
        const combo = eventToShortcutString(e);
        if (combo) {
          state.prefs.shortcuts[state.recordingShortcutKey] = combo;
          state.recordingShortcutKey = null;
          savePrefs();
          renderShortcutsTable();
        }
        return;
      }

      if (e.key === 'Escape') {
        closeAllTopMenus();
        if (!document.getElementById('settings-modal').classList.contains('hidden')) closeSettingsModal();
        if (!document.getElementById('palette-modal').classList.contains('hidden')) closePalette();
        if (!document.getElementById('folder-modal').classList.contains('hidden')) closeFolderModal();
        if (!document.getElementById('install-app-modal').classList.contains('hidden')) closeInstallAppModal();
        if (!document.getElementById('ext-md-modal').classList.contains('hidden')) closeExtMdModal();
        if (!document.getElementById('delete-modal').classList.contains('hidden')) closeDeleteModal();
        if (!document.getElementById('git-diff-modal').classList.contains('hidden')) closeGitDiffModal();
        return;
      }

      if (e.defaultPrevented) return;
      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      const insidePlainInput = (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') &&
        !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#monaco-container'));
      if (insidePlainInput && !e.ctrlKey && !e.metaKey && !e.altKey) return;

      const combo = eventToShortcutString(e);
      if (!combo) return;
      for (const [action, bound] of Object.entries(state.prefs.shortcuts)) {
        if (bound.toLowerCase() === combo.toLowerCase()) {
          e.preventDefault();
          executeShortcutAction(action);
          return;
        }
      }
    }, true);

    // Boot IDE
    (async function init() {
      applyUiTheme();
      applyLivePreviewSetting();
      initResizers();
      initPwaLifecycle();
      if (window.veriqDesktop && window.veriqDesktop.isElectron) {
        const envBtn1 = document.getElementById('open-desktop-env-btn');
        const envBtn2 = document.getElementById('open-desktop-env-agents-btn');
        const pwaBtn = document.getElementById('pwa-install-btn');
        if (envBtn1 && typeof window.veriqDesktop.openEnvFile === 'function') envBtn1.classList.remove('hidden');
        if (envBtn2 && typeof window.veriqDesktop.openEnvFile === 'function') envBtn2.classList.remove('hidden');
        if (pwaBtn) pwaBtn.classList.add('hidden');
        window.addEventListener('focus', () => {
          refreshServerModelsEnv();
        });
      }
      try {
        const preferred = INITIAL_SESSION.selectedModelId || localStorage.getItem('veriq.selectedModelId');
        if (preferred && state.models.some(m => m.id === preferred)) {
          state.selectedModelId = preferred;
        }
      } catch {}
      renderModelSelect();
      renderModelsList();
      renderExtensionsList();
      updateStatusFooter();
      const serverEnvVars = (state.serverSettings && Array.isArray(state.serverSettings.envVars)) ? state.serverSettings.envVars : [];
      if (serverEnvVars.length === 0) {
        const backupVars = readLocalEnvVarsBackup();
        if (backupVars.length > 0) {
          try {
            const res = await fetch('/api/settings', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ envVars: backupVars })
            });
            if (res.ok) {
              state.serverSettings = await readJsonSafe(res);
              await refreshServerModelsEnv();
            }
          } catch {}
        }
      } else {
        writeLocalEnvVarsBackup(serverEnvVars);
      }
      await initMonaco();
      applyEditorPrefs();
      scheduleLiveReviewTimer();
      const bootRoot = (INITIAL_SESSION && INITIAL_SESSION.activeRoot) ? INITIAL_SESSION.activeRoot : 'demo_repo';
      const bootTabs = (INITIAL_SESSION && Array.isArray(INITIAL_SESSION.openTabs)) ? INITIAL_SESSION.openTabs : [];
      const bootActiveFile = (INITIAL_SESSION && INITIAL_SESSION.activeFile) ? INITIAL_SESSION.activeFile : null;
      let loadRes = { hasCachedReport: true };
      try {
        loadRes = await loadWorkspaceTree(bootRoot, bootTabs.length === 0, {
          preserveReport: true,
          skipActivate: true,
          restoreTabs: bootTabs,
          restoreActiveFile: bootActiveFile,
        });
      } catch (err) {
        logOutput('Failed to load ' + bootRoot + ': ' + String(err));
        if (bootRoot !== 'demo_repo') {
          try {
            loadRes = await loadWorkspaceTree('demo_repo', true);
          } catch {}
        }
      }
      syncMonacoMarkers();
      renderFindings();
      renderSummary();
      if (!loadRes.hasCachedReport) {
        await runWorkspaceReview();
      }
      if (state.inspectorTab === 'preview') renderLivePreview();
      logOutput('Workbench ready');
    })();
  </script>
</body>
</html>
`;
}
