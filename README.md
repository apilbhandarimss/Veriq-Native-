# Veriq (Beta)

> **Tired of slop code. Tired of expensive code review subscriptions. Tired of AI tools that take control away from developers.**
>
> Your code deserves more than a generic chatbot response. It deserves a proper review.

**Veriq** is an AI-powered code review workbench built around Google's **Gemini API**. It uses Gemini to analyse source code, identify bugs, security vulnerabilities, memory-safety issues, and architectural weaknesses, then turns those findings into actionable, line-specific fixes.

**Works best on Linux-Fish, may show problem in windows terminal, we are working on fixing it**
**also run it in browser, do not trust inbuilt browsers**

But AI shouldn't have to do everything.

Veriq combines Gemini-powered code analysis with deterministic static evaluators, compiler diagnostics, and local AI models. Run simple checks offline at **$0 token cost**, reserve Gemini for problems that require contextual reasoning, and use the AI providers you already have access to without paying another subscription markup.

All of this comes in a lightweight, zero-telemetry editor with direct-on-disk editing and Open VSX extensions.

**Review intelligently. Spend tokens deliberately. Keep control of your code.**

> **Beta Notice:** Veriq is currently in Beta. Core editing, direct-on-disk workspace browsing, local static evaluators, Open VSX extensions, and multi-provider AI reviews work end-to-end, while edge-case language heuristics and toolchain ergonomics are actively evolving. Commit or back up your repository before applying bulk AI fixes.

> **Token Usage Warning (Large Codebases):** Whole-repository AI reviews send chunked source context across quality, memory-leak, security, and triage passes. Large codebases can consume substantial tokens on paid API plans. Start with the **Offline Rule Evaluator ($0 tokens)**, scope reviews with **Current File / Live Review**, keep `.gitignore` clean, and use SHA-256 caching or a local Ollama model for large directories.

![Veriq Workbench reviewing theseusship-(ship-0.1)](public/assets/aistudio/image_7e52706d.png)

---

## Gemini-Powered AI Code Review

Gemini is at the heart of Veriq's AI review workflow. Rather than simply providing a chat interface for source code, Veriq integrates model-powered analysis directly into the development and debugging process.

- **Contextual Code Analysis:** Send source code to Gemini for analysis of bugs, code quality, security weaknesses, memory-safety concerns, and other potential issues.
- **Multi-Pass Reviews:** Run separate quality, memory-leak, security, and triage passes to examine different dimensions of a codebase.
- **Repository-Level Understanding:** Review multiple files with chunked source context instead of limiting analysis to isolated snippets.
- **Actionable Findings:** Turn AI analysis into structured review findings with severity levels, file paths, line numbers, and explanations.
- **AI-Powered Fixes:** Ask Gemini to fix individual findings using bounded source context, then apply the generated changes directly in the editor.
- **Architecture Analysis:** Generate project descriptions and architectural reports to understand subsystems, dependencies, and potential design weaknesses.

Veriq also supports Anthropic Claude and OpenAI-compatible local endpoints, allowing developers to choose their preferred model and provider.

## Features & Full IDE Capabilities

### 1. Line-by-Line Bug Fixing (AI & Deterministic)

- **Ask AI to Fix:** Click **Ask AI to Fix** on any finding to focus the relevant line range in Monaco, send a bounded `±25`-line context slice to your active model, patch only the target lines in the editor, and write changes directly to disk.
- **Apply Suggestion ($0 Tokens):** Deterministic evaluators (`Secret Shield`, `C/C++ Memory & Safety`, `Python Essentials`, `JS/TS Strict Guard`, `TODO/FIXME Tracker`) and review cards include drop-in fixes. Jump to the relevant location with **Go to line** and apply fixes individually using **Apply Suggestion**, without consuming AI tokens.
- **Live Review:** Toggle **Live Review** to automatically evaluate the active file as you edit.

### 2. Compiler + Deterministic Evaluators First ($0 Tokens)

Not every problem needs an LLM. Veriq includes offline evaluators that catch common issues without API calls.

- **Secret Shield:** Flags hardcoded AWS, GitHub, Gemini, Slack tokens, private keys, and password literals before they get committed.
- **C/C++ Memory & Safety:** Flags `malloc`/`free` asymmetry, unsafe C string functions, and suggests RAII containers.
- **Python Essentials & JS/TS Strict Guard:** Catches SQLi f-strings, bare `except`, mutable defaults, `var`, loose equality (`==`), and unsafe DOM writes.
- **Offline Rule Evaluator:** Run the full static review and triage pipeline completely offline at $0 token cost.

**The idea is simple: let deterministic tools handle deterministic problems. Save Gemini inference for analysis that actually benefits from AI reasoning.**

### 3. Configurable Project Files & Build Runner (CMake, C/C++, Python, Node.js, React)

- **Auto-Discovery & `veriq.targets.json`:** Automatically detects executables from `CMakeLists.txt` (`CMAKE_CXX_STANDARD`, `include_directories`, `add_compile_options`, `add_executable`), root `*.cpp`, `main.py`, and `app.py` — or configure `cmake`, `cpp`, `c`, `python`, `node`, and `custom` targets in `veriq.targets.json` with custom flags, include directories, and arguments.
- **Project Scaffolding:** Bootstrap ready-to-run C++ (CMake), Python, or React projects from the **Project** menu.
- **Compiler Diagnostics & Sandboxed Terminal:** Run builds, parse structured `file:line:column` compiler diagnostics, execute commands in the workspace terminal, and inspect **Live Preview** for web projects.

### 4. Full Workbench, Open VSX Extensions & Custom Rules

- **Monaco Editor & IntelliSense:** Configure Dark/Light themes, font size, tab width, word wrap, Minimap, Clean Format, and workspace symbol indexing (multi-language IntelliSense for Python, C++, JS/TS, Go, Rust) while editing files directly on disk.
- **Open VSX Registry + Custom Extensions:** Search and install themes, grammars, and tooling from Open VSX without marketplace lock-in, or define custom regex rules and project-wide `instructions.md` guidelines.
- **Architecture Docs:** Generate `PROJECT_DESCRIPTION.md` automatically via **Make a Description** and export Markdown reports via **Export MD**.

### 5. Secret Keys, Toolchain & Local/API AI Management

- **Environment Variables & Secret Keys:** Add API keys (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `LOCAL_API_KEY`) or project runtime secrets in **Settings → Environment Variables** (or paste a `.env` block). Keys stay server-side in local settings and are injected into terminal runs, builds, and AI calls without exposing secrets.
- **Toolchain & Paths:** Override `g++`, `gcc`, `cmake`, `python3`, `node`, default C++ standard (`c++17`/`c++20`/`c++23`), and extra `PATH` directories in Settings.
- **Local & API Agents:** Connect **Google Gemini**, **Anthropic Claude**, Ollama (`OLLAMA_HOST=http://localhost:11434`), or LM Studio / vLLM (`OPENAI_BASE_URL`). Customize system prompts per agent and verify connectivity with the built-in test button.

![Veriq Settings and Extensions](public/assets/aistudio/image_1f3febeb.png)

---

## Running Veriq Locally

### Prerequisites

- **Node.js 20+** (Node.js 22 recommended) and **npm**
- Optional: `g++` / `cmake` / `python3` for native build and run targets
- Optional: **Ollama** (local models) or a Gemini / Anthropic API key

### 1. Clone & Install

```bash
git clone https://github.com/apilbhandarimss/Veriq.git
cd Veriq
npm install
```

### 2. Configure Environment (Optional for Offline Mode)

```bash
cp .env.example .env
```

Edit `.env` with only the providers you want to use. Leave API credentials blank to use the Offline Rule Evaluator at $0 token cost.

```dotenv
# Google Gemini
GEMINI_API_KEY=
GEMINI_MODEL=

# Anthropic Claude
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=

# Local Ollama / OpenAI-compatible
OLLAMA_HOST=http://localhost:11434
LOCAL_MODEL=
OPENAI_BASE_URL=
OPENAI_API_KEY=
VERIQ_DEFAULT_PROVIDER=
```

### 3. Start the Editor

Development mode:

```bash
npm run dev
```

Or build and run in production mode:

```bash
npm run build
npm start
```

Then open **http://localhost:3000** in your browser:

1. Click **Project** to browse and open a local folder or file directly on disk (no browser upload needed).
2. Choose an evaluator or model in the top bar. Select **Offline Rule Evaluator** for $0 token usage, or configure Gemini for AI-powered reviews.
3. Click **Review** (or press `Ctrl+S` / `Cmd+S` to save directly to disk and re-evaluate).

---

## Real Output Example: `theseusship-(ship-0.1)`

Veriq includes real output from reviewing a hybrid **C++20 + Lua + React** codebase:

<text>22 files · ~10,162 tokens · 11.63 seconds · Overall Risk: HIGH</text>

- **Full Markdown Report:** [`public/assets/aistudio/veriq-report_4__b702b1a9.md`](public/assets/aistudio/veriq-report_4__b702b1a9.md)
- **Security & Bug Findings:** Flagged `3 CRITICAL`, `2 HIGH`, and `3 MEDIUM` issues, including:
  - Uninitialized `raw_data[0]` access and incomplete function body in `TheseusShip/src/packages/ui/ui_manager.cpp:12-16`.
  - `CWE-476` NULL pointer dereference.
  - Lua stack calculation risk in `lua_runtime.cpp:91`.
  - `CWE-22` path traversal in `ship.cpp:53-54`.
  - `CWE-20` missing string length validation in `lua_bindings.cpp:182-190`.
- **Architecture & Inventory (`PROJECT_DESCRIPTION.md`):** Automatically mapped four logical subsystems (**UI System**, **Lua Runtime**, **Core Engine**, **Graphics Backend**), inventoried all 22 files (`hpp (10)`, `cpp (9)`, `tsx (2)`, `ts (1)`) with line counts and key symbols, and surfaced seven architectural flaws and security risks.

This is an example of Veriq's AI-assisted review workflow producing concrete findings and a structured report from an actual multi-language project.

---

## GitHub Pages Site (`/docs`)

The scroll-based project showcase lives in [`docs/index.html`](docs/index.html), with interactive examples and screenshots in `docs/assets/`.

To publish it with GitHub Pages:

1. Push this repository to GitHub.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**.
4. Choose your default branch (`main`), set the folder to **`/docs`**, and click **Save**.

---

**Veriq is about giving developers control over their code, their tools, and their AI spending.**
