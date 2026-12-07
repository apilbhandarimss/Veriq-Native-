import { Category, Confidence, Finding, Severity } from "../core/schemas.js";
import { ExtensionRegistry, extensionRegistry } from "../core/extensions.js";

interface SecretPattern {
  name: string;
  pattern: RegExp;
  severity: Severity;
}

const SECRET_PATTERNS: SecretPattern[] = [
  {
    name: "AWS Access Key ID",
    pattern: /(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/,
    severity: Severity.CRITICAL,
  },
  {
    name: "GitHub Personal Access Token",
    pattern: /gh[pousr]_[A-Za-z0-9_]{36,255}/,
    severity: Severity.CRITICAL,
  },
  {
    name: "Google API / Gemini Key",
    pattern: /AIza[0-9A-Za-z\-_]{35}/,
    severity: Severity.CRITICAL,
  },
  {
    name: "Generic Private Key Header",
    pattern: /-----BEGIN (?:RSA|OPENSSH|DSA|EC|PGP)? PRIVATE KEY-----/,
    severity: Severity.CRITICAL,
  },
  {
    name: "Slack Bot/Webhook Token",
    pattern: /xox[baprs]-[0-9]{10,13}-[0-9]{10,13}-[a-zA-Z0-9]{24,32}/,
    severity: Severity.CRITICAL,
  },
  {
    name: "Hardcoded Password Assignment",
    pattern: /(?:password|passwd|pwd|secret_key|api_key)\s*=\s*['"][^'"]{8,}['"]/i,
    severity: Severity.HIGH,
  },
];

export class StaticScanner {
  static scanFile(relativePath: string, content: string, customInstructions?: string): Finding[] {
    const findings: Finding[] = [];
    const lines = content.split(/\r?\n/);
    const ext = relativePath.split(".").pop()?.toLowerCase() || "";

    // 1. Secret scanning (veriq.secret-shield)
    if (extensionRegistry.isEnabled("veriq.secret-shield")) {
      lines.forEach((line, idx) => {
        const lineIdx = idx + 1;
        const stripped = line.trim();
        if (
          stripped.startsWith("#") &&
          (stripped.toLowerCase().includes("dummy") || stripped.toLowerCase().includes("sample_only"))
        ) {
          return;
        }

        for (const { name, pattern, severity } of SECRET_PATTERNS) {
          if (pattern.test(line)) {
            findings.push({
              id: `SEC-${relativePath}-${lineIdx}`,
              file: relativePath,
              line_start: lineIdx,
              line_end: lineIdx,
              category: Category.SECURITY,
              severity,
              confidence: Confidence.CERTAIN,
              title: `Hardcoded Secret Detected: ${name}`,
              explanation: `Line ${lineIdx} contains a live signature matching ${name}. Hardcoding sensitive credentials poses an immediate risk of compromise.`,
              suggested_fix: "Move secret into environment variables or a secret vault (e.g., process.env / os.getenv(...)).",
              scanner: "static-regex",
              extension_id: "veriq.secret-shield",
              extension_name: "Secret Shield",
            });
          }
        }
      });
    }

    // 2. Python static checks & basic improvements (veriq.python-essentials)
    if (ext === "py" && extensionRegistry.isEnabled("veriq.python-essentials")) {
      lines.forEach((line, idx) => {
        const lineIdx = idx + 1;
        const trimmed = line.trim();
        if (trimmed.startsWith("#")) return;

        if (/f["'](?:SELECT|INSERT|UPDATE|DELETE)\b.*\{.*\}["']/i.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-sqli`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.SECURITY,
            severity: Severity.CRITICAL,
            confidence: Confidence.HIGH,
            title: "Potential SQL injection via formatted query string",
            explanation: "Interpolating user input directly into SQL statements allows attackers to manipulate query logic.",
            suggested_fix: 'cursor.execute("SELECT * FROM users WHERE username = ?", (user_input,))',
            scanner: "static-suggestion",
            extension_id: "veriq.python-essentials",
            extension_name: "Python Essentials",
          });
        }

        if (/^\s*except\s*:\s*(?:#.*)?$/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-except`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.QUALITY,
            severity: Severity.MEDIUM,
            confidence: Confidence.HIGH,
            title: "Use specific exception type instead of bare except",
            explanation: "Bare except clauses catch SystemExit and KeyboardInterrupt, hiding bugs and making cancellation difficult.",
            suggested_fix: "except Exception as err:",
            scanner: "static-suggestion",
            extension_id: "veriq.python-essentials",
            extension_name: "Python Essentials",
          });
        }

        if (/=\s*sqlite3\.connect\(/.test(line) && !content.includes(".close()")) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-conn`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.MEMORY_LEAK,
            severity: Severity.MEDIUM,
            confidence: Confidence.HIGH,
            title: "Database connection opened without closing or context manager",
            explanation: "Unclosed database connections leak file descriptors and lock SQLite writes under load.",
            suggested_fix: 'with sqlite3.connect("users.db") as conn:\n    cursor = conn.cursor()',
            scanner: "static-suggestion",
            extension_id: "veriq.python-essentials",
            extension_name: "Python Essentials",
          });
        }

        if (/=\s*open\(/.test(line) && !/^\s*with\s+/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-open`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.MEMORY_LEAK,
            severity: Severity.LOW,
            confidence: Confidence.MEDIUM,
            title: "Prefer 'with open(...)' context manager",
            explanation: "Using a context manager guarantees the file handle is closed even if an exception is raised.",
            suggested_fix: "with open(path, 'r', encoding='utf-8') as f:",
            scanner: "static-suggestion",
            extension_id: "veriq.python-essentials",
            extension_name: "Python Essentials",
          });
        }

        if (/def\s+\w+\([^)]*=\s*(\[\]|\{\})/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-mutable`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.QUALITY,
            severity: Severity.MEDIUM,
            confidence: Confidence.HIGH,
            title: "Avoid mutable default arguments in function signature",
            explanation: "Default list or dict arguments are shared across every call to the function.",
            suggested_fix: "def fn(items=None):\n    items = [] if items is None else items",
            scanner: "static-suggestion",
            extension_id: "veriq.python-essentials",
            extension_name: "Python Essentials",
          });
        }

        if (/^\s*print\(/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-print`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.QUALITY,
            severity: Severity.INFO,
            confidence: Confidence.MEDIUM,
            title: "Replace print() with structured logging",
            explanation: "Using Python's logging module gives you log levels, timestamps, and output control in production.",
            suggested_fix: line.replace("print(", "logger.info("),
            scanner: "static-suggestion",
            extension_id: "veriq.python-essentials",
            extension_name: "Python Essentials",
          });
        }
      });
    }

    // 3. JavaScript / TypeScript static checks & basic improvements (veriq.ts-strict)
    if (["js", "jsx", "ts", "tsx"].includes(ext) && extensionRegistry.isEnabled("veriq.ts-strict")) {
      lines.forEach((line, idx) => {
        const lineIdx = idx + 1;
        const trimmed = line.trim();
        if (trimmed.startsWith("//") || trimmed.startsWith("/*")) return;

        if (/\bvar\s+\w+/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-var`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.QUALITY,
            severity: Severity.LOW,
            confidence: Confidence.HIGH,
            title: "Prefer 'const' or 'let' instead of 'var'",
            explanation: "'var' is function-scoped and hoisted, which frequently causes subtle shadowing and closure bugs.",
            suggested_fix: line.replace(/\bvar\b/, "const"),
            scanner: "static-suggestion",
            extension_id: "veriq.ts-strict",
            extension_name: "JS / TS Strict Guard",
          });
        }

        if (/[^=!]==[^=]/.test(line) || /[^!]!=[^=]/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-eq`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.QUALITY,
            severity: Severity.LOW,
            confidence: Confidence.MEDIUM,
            title: "Use strict equality (=== / !==)",
            explanation: "Loose equality performs implicit type coercion that can produce unexpected truthy/falsy matches.",
            suggested_fix: line.replace(/([^=!])==([^=])/g, "$1===$2").replace(/([^!])!=([^=])/g, "$1!==$2"),
            scanner: "static-suggestion",
            extension_id: "veriq.ts-strict",
            extension_name: "JS / TS Strict Guard",
          });
        }

        if (/\.innerHTML\s*=/.test(line) || /\beval\s*\(/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-xss`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.SECURITY,
            severity: Severity.HIGH,
            confidence: Confidence.HIGH,
            title: "Avoid unsafe DOM injection or eval()",
            explanation: "Direct innerHTML assignment or eval() exposes the application to Cross-Site Scripting (XSS) and code injection.",
            suggested_fix: line.includes("innerHTML")
              ? line.replace(/\.innerHTML\s*=/, ".textContent =")
              : "// Parse structured JSON or use a safe dispatch map instead of eval()",
            scanner: "static-suggestion",
            extension_id: "veriq.ts-strict",
            extension_name: "JS / TS Strict Guard",
          });
        }

        if (/catch\s*\([^)]*\)\s*\{\s*\}/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-emptycatch`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.QUALITY,
            severity: Severity.MEDIUM,
            confidence: Confidence.HIGH,
            title: "Empty catch block swallows errors silently",
            explanation: "Swallowing exceptions makes runtime failures invisible during debugging and leaves state inconsistent.",
            suggested_fix: line.replace(/\{\s*\}/, "{\n  console.error(err);\n}"),
            scanner: "static-suggestion",
            extension_id: "veriq.ts-strict",
            extension_name: "JS / TS Strict Guard",
          });
        }

        if (/^\s*console\.log\(/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-console`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.QUALITY,
            severity: Severity.INFO,
            confidence: Confidence.MEDIUM,
            title: "Debug console.log statement",
            explanation: "Remove leftover console.log calls or route through a configurable logger before shipping.",
            suggested_fix: "",
            scanner: "static-suggestion",
            extension_id: "veriq.ts-strict",
            extension_name: "JS / TS Strict Guard",
          });
        }
      });
    }

    // 4. C/C++ memory leak heuristic & basic improvements (veriq.cpp-memory)
    if (["c", "cpp", "cc", "cxx", "h", "hpp"].includes(ext) && extensionRegistry.isEnabled("veriq.cpp-memory")) {
      const contentLower = content.toLowerCase();
      const mallocCount = (contentLower.match(/\b(?:malloc|calloc|realloc)\s*\(/g) || []).length;
      const freeCount = (contentLower.match(/\bfree\s*\(/g) || []).length;
      if (mallocCount > freeCount) {
        findings.push({
          id: `LEAK-${relativePath}-malloc-asymmetry`,
          file: relativePath,
          line_start: 1,
          line_end: Math.min(lines.length, 30),
          category: Category.MEMORY_LEAK,
          severity: Severity.HIGH,
          confidence: Confidence.HIGH,
          title: "Allocation / Deallocation Asymmetry Detected",
          explanation: `File contains ${mallocCount} heap allocation calls but only ${freeCount} free() calls. Ensure every heap allocation has an explicit, guaranteed deallocation path or use std::unique_ptr / std::vector.`,
          suggested_fix:
            "// Replace raw pointer allocations with RAII containers:\nstd::unique_ptr<T> item = std::make_unique<T>();",
          scanner: "static-analyzer",
          extension_id: "veriq.cpp-memory",
          extension_name: "C/C++ Memory & Safety",
        });
      } else if (mallocCount > 0) {
        let allocLine = -1;
        let braceDepth = 0;
        let allocDepth = 0;
        let sawFreeInBlock = false;
        for (let i = 0; i < lines.length; i++) {
          const ln = lines[i];
          const trimmedLn = ln.trim();
          if (trimmedLn.startsWith("//")) continue;
          if (/\b(?:malloc|calloc|realloc)\s*\(/.test(ln) && allocLine === -1) {
            allocLine = i + 1;
            allocDepth = braceDepth;
            sawFreeInBlock = false;
          }
          if (allocLine !== -1 && /\bfree\s*\(/.test(ln)) {
            sawFreeInBlock = true;
          }
          if (allocLine !== -1 && !sawFreeInBlock && i + 1 > allocLine && /\breturn\s+(?:nullptr|NULL|-1|false|0)\s*;/.test(trimmedLn)) {
            findings.push({
              id: `LEAK-${relativePath}-${i + 1}-early-return`,
              file: relativePath,
              line_start: allocLine,
              line_end: i + 1,
              category: Category.MEMORY_LEAK,
              severity: Severity.HIGH,
              confidence: Confidence.HIGH,
              title: "Heap allocation leaked on early return path",
              explanation: `Memory allocated on line ${allocLine} is not freed before returning on line ${i + 1}. Prefer RAII containers like std::vector or std::unique_ptr.`,
              suggested_fix: "std::vector<char> buffer(length + 1024);",
              scanner: "static-analyzer",
              extension_id: "veriq.cpp-memory",
              extension_name: "C/C++ Memory & Safety",
            });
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
        const lineIdx = idx + 1;
        if (/\b(strcpy|strcat|sprintf|gets)\s*\(/.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-unsafe-cstr`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.SECURITY,
            severity: Severity.HIGH,
            confidence: Confidence.HIGH,
            title: "Unsafe unbounded C string function",
            explanation: "Functions like strcpy/sprintf/gets do not check destination buffer bounds and can cause buffer overflows.",
            suggested_fix: "// Use bounded equivalents (strncpy, snprintf) or std::string",
            scanner: "static-suggestion",
            extension_id: "veriq.cpp-memory",
            extension_name: "C/C++ Memory & Safety",
          });
        }
      });
    }

    // 5. TODO / FIXME tracker (veriq.todo-tracker)
    if (extensionRegistry.isEnabled("veriq.todo-tracker")) {
      lines.forEach((line, idx) => {
        const lineIdx = idx + 1;
        if (/(?:#|\/\/|\/\*)\s*(TODO|FIXME)\b/i.test(line)) {
          findings.push({
            id: `IMP-${relativePath}-${lineIdx}-todo`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: Category.QUALITY,
            severity: Severity.INFO,
            confidence: Confidence.CERTAIN,
            title: "Pending TODO / FIXME marker",
            explanation: line.trim(),
            suggested_fix: "",
            scanner: "static-suggestion",
            extension_id: "veriq.todo-tracker",
            extension_name: "TODO & FIXME Tracker",
          });
        }
      });
    }

    // 6. User-installed Custom Extensions & instructions.md directives
    const dynamicRules = [...extensionRegistry.getActiveCustomRules()];
    if (customInstructions && !relativePath.toLowerCase().endsWith("instructions.md")) {
      dynamicRules.push(...ExtensionRegistry.parseInstructionDirectives("instructions", "instructions.md", customInstructions));
    }

    for (const rule of dynamicRules) {
      const matchesExt = rule.extensions.includes("*") || rule.extensions.includes(ext);
      if (!matchesExt) continue;
      let regex: RegExp;
      try {
        regex = new RegExp(rule.pattern, rule.flags || "i");
      } catch {
        continue;
      }
      lines.forEach((line, idx) => {
        const lineIdx = idx + 1;
        if (regex.test(line)) {
          findings.push({
            id: `EXT-${rule.id}-${relativePath}-${lineIdx}`,
            file: relativePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: rule.category,
            severity: rule.severity,
            confidence: Confidence.HIGH,
            title: rule.title,
            explanation: rule.explanation,
            suggested_fix: rule.suggested_fix || "",
            scanner: "extension",
            extension_id: rule.extensionId || rule.id,
            extension_name: rule.extensionName || "Custom Extension",
          });
        }
      });
    }

    return findings;
  }
}
