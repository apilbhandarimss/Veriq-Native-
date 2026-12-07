import { ModelProvider } from "./base.js";

export class MockProvider extends ModelProvider {
  constructor(modelName: string = "mock-evaluator") {
    super(modelName);
  }

  private buildOfflineFix(userPrompt: string): Record<string, unknown> {
    const fileMatch = userPrompt.match(/^File:\s*(.+)$/m);
    const rangeMatch = userPrompt.match(/^TargetLines:\s*(\d+)-(\d+)$/m);
    const titleMatch = userPrompt.match(/^Title:\s*(.+)$/m);
    const fixHintMatch = userPrompt.match(/^SuggestedFix:\s*([\s\S]*?)\n(?:---|$)/m);

    const filePath = (fileMatch?.[1] || "").trim();
    const sLine = Math.max(1, Number(rangeMatch?.[1] || 1));
    const eLine = Math.max(sLine, Number(rangeMatch?.[2] || sLine));
    const title = (titleMatch?.[1] || "").toLowerCase();
    const suggestedFix = (fixHintMatch?.[1] || "").trim();

    const lineMap = new Map<number, string>();
    for (const m of userPrompt.matchAll(/^\s*(\d+)\s*\|\s?(.*)$/gm)) {
      lineMap.set(Number(m[1]), m[2]);
    }

    const firstLine = lineMap.get(sLine) ?? "";
    const indent = (firstLine.match(/^(\s*)/)?.[1]) || "";
    const ext = filePath.split(".").pop()?.toLowerCase() || "";

    // 1. C/C++ malloc/calloc early return leak -> insert free(var) before early return
    if (["c", "cpp", "cc", "cxx", "h", "hpp"].includes(ext) && (title.includes("leak") || title.includes("allocation") || title.includes("memory"))) {
      let allocVar = "buffer";
      for (let ln = Math.max(1, sLine - 15); ln <= eLine; ln++) {
        const text = lineMap.get(ln) || "";
        const allocM = text.match(/\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:\([^)]+\)\s*)?(?:malloc|calloc|realloc)\s*\(/);
        if (allocM) {
          allocVar = allocM[1];
          break;
        }
      }
      for (let ln = sLine; ln <= Math.min(eLine + 10, sLine + 30); ln++) {
        const text = lineMap.get(ln);
        const prevText = lineMap.get(ln - 1) || "";
        if (new RegExp(`if\\s*\\(\\s*!\\s*${allocVar}\\b`).test(prevText)) continue;
        if (text && /\breturn\s+(?:nullptr|NULL|-1|false|0)\s*;/.test(text.trim())) {
          const retIndent = (text.match(/^(\s*)/)?.[1]) || indent;
          return {
            startLine: ln,
            endLine: ln,
            replacementCode: `${retIndent}free(${allocVar});\n${text}`,
            explanation: `Freed heap pointer '${allocVar}' immediately before early return on line ${ln}.`,
          };
        }
      }
    }

    // 2. Hardcoded secret / password literal -> read from environment
    for (let ln = sLine; ln <= eLine; ln++) {
      const text = lineMap.get(ln) || "";
      const secM = text.match(/^(\s*)((?:(?:export\s+)?(?:const|let|var)\s+)?)([A-Za-z_][A-Za-z0-9_]*)\s*=\s*['"][^'"]{4,}['"](\s*;?)\s*(?:#.*|\/\/.*)?$/);
      if (secM && (title.includes("secret") || title.includes("credential") || title.includes("password") || /key|token|secret|pass|pwd/i.test(secM[3]))) {
        const [, lIndent, declPrefix, varName, semi] = secM;
        if (ext === "py") {
          return {
            startLine: ln,
            endLine: ln,
            replacementCode: `${lIndent}${varName} = os.environ.get("${varName}", "")`,
            explanation: `Replaced hardcoded '${varName}' literal with os.environ.get("${varName}", "").`,
          };
        }
        return {
          startLine: ln,
          endLine: ln,
          replacementCode: `${lIndent}${declPrefix || "const "}${varName} = process.env.${varName} || ""${semi || ";"}`,
          explanation: `Replaced hardcoded '${varName}' literal with process.env.${varName}.`,
        };
      }
    }

    // 3. Python SQL injection f-string -> parameterized sqlite query
    if (ext === "py" && (title.includes("sql") || /f["'](?:SELECT|INSERT|UPDATE|DELETE)\b/i.test(firstLine))) {
      const fMatch = firstLine.match(/^(\s*)(?:query\s*=\s*)?f(["'])([\s\S]*)\2\s*$/);
      if (fMatch) {
        const [, lIndent, , rawSql] = fMatch;
        const params: string[] = [];
        const paramSql = rawSql.replace(/['"]?\{([A-Za-z_][A-Za-z0-9_.]*)\}['"]?/g, (_full, expr) => {
          params.push(expr);
          return "?";
        });
        const nextLine = lineMap.get(sLine + 1) || "";
        const executesQueryVar = /\bcursor\.execute\s*\(\s*query\s*\)/.test(nextLine);
        if (executesQueryVar && params.length > 0) {
          return {
            startLine: sLine,
            endLine: sLine + 1,
            replacementCode: `${lIndent}cursor.execute("${paramSql}", (${params.join(", ")}${params.length === 1 ? "," : ""}))`,
            explanation: "Converted formatted SQL query string into a parameterized cursor.execute() call.",
          };
        }
        if (params.length > 0) {
          return {
            startLine: sLine,
            endLine: sLine,
            replacementCode: `${lIndent}cursor.execute("${paramSql}", (${params.join(", ")}${params.length === 1 ? "," : ""}))`,
            explanation: "Converted formatted SQL string into a parameterized query.",
          };
        }
      }
    }

    // 4. Python unclosed sqlite3.connect -> add finally: conn.close()
    if (ext === "py" && /sqlite3\.connect\s*\(/.test(firstLine)) {
      const connVar = firstLine.match(/([A-Za-z_][A-Za-z0-9_]*)\s*=\s*sqlite3\.connect/)?.[1] || "conn";
      let tryLine = -1;
      let tryIndent = indent;
      let lastBodyLine = sLine;
      for (let ln = sLine + 1; ln <= sLine + 25; ln++) {
        const t = lineMap.get(ln);
        if (t === undefined) break;
        const trimmed = t.trim();
        if (/^def\s+|^class\s+/.test(trimmed)) break;
        if (/^try\s*:/.test(trimmed) && tryLine === -1) {
          tryLine = ln;
          tryIndent = (t.match(/^(\s*)/)?.[1]) || indent;
        }
        if (trimmed && !trimmed.startsWith("#")) lastBodyLine = ln;
      }
      if (tryLine !== -1 && lastBodyLine >= tryLine) {
        const lastText = lineMap.get(lastBodyLine) || "";
        return {
          startLine: lastBodyLine,
          endLine: lastBodyLine,
          replacementCode: `${lastText}\n${tryIndent}finally:\n${tryIndent}    ${connVar}.close()`,
          explanation: `Added finally block to guarantee ${connVar}.close() is called.`,
        };
      }
    }

    // 5. Python bare except:
    if (ext === "py" && /^\s*except\s*:\s*(?:#.*)?$/.test(firstLine)) {
      const hasSqlite = Array.from(lineMap.values()).some((l) => l.includes("sqlite3"));
      const excType = hasSqlite ? "sqlite3.Error" : "Exception";
      return {
        startLine: sLine,
        endLine: sLine,
        replacementCode: `${indent}except ${excType} as err:`,
        explanation: `Replaced bare except clause with '${excType} as err'.`,
      };
    }

    // 6. Python print() -> logging.info()
    if (ext === "py" && /^\s*print\s*\(/.test(firstLine)) {
      return {
        startLine: sLine,
        endLine: sLine,
        replacementCode: firstLine.replace(/\bprint\s*\(/, "logging.info("),
        explanation: "Replaced print() call with structured logging.info().",
      };
    }

    // 7. JS/TS quick fixes
    if (["js", "jsx", "ts", "tsx"].includes(ext)) {
      if (/\bvar\s+/.test(firstLine)) {
        return {
          startLine: sLine,
          endLine: sLine,
          replacementCode: firstLine.replace(/\bvar\b/, "const"),
          explanation: "Replaced function-scoped 'var' with block-scoped 'const'.",
        };
      }
      if (/\.innerHTML\s*=/.test(firstLine)) {
        return {
          startLine: sLine,
          endLine: sLine,
          replacementCode: firstLine.replace(/\.innerHTML\s*=/, ".textContent ="),
          explanation: "Replaced unsafe .innerHTML assignment with .textContent.",
        };
      }
      if (/[^=!]==[^=]/.test(firstLine) || /[^!]!=[^=]/.test(firstLine)) {
        return {
          startLine: sLine,
          endLine: sLine,
          replacementCode: firstLine.replace(/([^=!])==([^=])/g, "$1===$2").replace(/([^!])!=([^=])/g, "$1!==$2"),
          explanation: "Replaced loose equality with strict equality.",
        };
      }
      if (/catch\s*\([^)]*\)\s*\{\s*\}/.test(firstLine)) {
        return {
          startLine: sLine,
          endLine: sLine,
          replacementCode: firstLine.replace(/\{\s*\}/, "{\n" + indent + "  console.error(err);\n" + indent + "}"),
          explanation: "Added error logging inside empty catch block.",
        };
      }
    }

    // 8. Fallback to concrete non-comment suggestedFix if provided
    if (suggestedFix && !suggestedFix.startsWith("//") && !suggestedFix.startsWith("Move secret into")) {
      const reindented = suggestedFix
        .split(/\r?\n/)
        .map((l) => (l.trim() ? `${indent}${l.replace(/^\s+/, "")}` : l))
        .join("\n");
      return {
        startLine: sLine,
        endLine: eLine,
        replacementCode: reindented,
        explanation: "Applied suggested remediation for this issue.",
      };
    }

    return {
      startLine: sLine,
      endLine: sLine,
      replacementCode: `${firstLine}  ${ext === "py" ? "#" : "//"} TODO(veriq): ${title || "Review and remediate finding"}`,
      explanation: "Annotated target line for review; select a cloud or local LLM for custom refactoring.",
    };
  }

  async analyze(
    systemPrompt: string,
    userPrompt: string,
    _responseSchema?: Record<string, unknown>,
    _temperature: number = 0.1
  ): Promise<Record<string, unknown>> {
    if (systemPrompt.includes("replacementCode")) {
      return this.buildOfflineFix(userPrompt);
    }

    const hasCustomInstructions =
      systemPrompt.includes("CUSTOM REVIEW & EXTENSION INSTRUCTIONS") ||
      userPrompt.includes("Active instructions.md");

    if (systemPrompt.includes("risk_level") || systemPrompt.includes("Triage")) {
      const files = Array.from(userPrompt.matchAll(/^- ([^\s(]+) \(\d+ lines\)/gm)).map((m) => m[1]);
      const hasCrit = /Critical:\s*[1-9]\d*/.test(userPrompt);
      const hasHigh = /High:\s*[1-9]\d*/.test(userPrompt);
      const hasAny = /Total:\s*[1-9]\d*/.test(userPrompt);
      const instSuffix = hasCustomInstructions ? " Evaluated against active instructions.md rules." : "";

      if (files.includes("server.cpp") && files.includes("config.py")) {
        return {
          risk_level: "high",
          reason: `Critical resource leaks and credential exposures detected in backend components.${instSuffix}`,
          cohorts: [
            {
              name: "Backend Services & Storage",
              description: "C++ memory management, socket connections, and database queries",
              files: files.filter((f) => f.endsWith(".cpp") || f.includes("database")),
            },
            {
              name: "Configuration & Secrets",
              description: "Credential loading and auth header construction",
              files: files.filter((f) => f.includes("config") || f.includes("auth")),
            },
          ],
          plain_english_summary:
            "The codebase handles configuration and data/network processing. " +
            "Unfreed heap allocations on error paths, unclosed database connections, and hardcoded credentials introduce critical reliability and security risks.",
        };
      }

      const riskLevel = hasCrit || hasHigh ? "high" : hasAny ? "medium" : "low";
      return {
        risk_level: riskLevel,
        reason: hasAny
          ? `Findings detected across active workspace files. Review prioritized diagnostics below.${instSuffix}`
          : `No critical issues detected across scanned files.${instSuffix}`,
        cohorts: [
          {
            name: "Active Workspace",
            description: `Reviewed ${files.length} source file${files.length === 1 ? "" : "s"} in the current directory`,
            files,
          },
        ],
        plain_english_summary: hasAny
          ? `Reviewed ${files.length} file${files.length === 1 ? "" : "s"}. Static and heuristic checks surfaced actionable security, resource lifecycle, and code quality improvements.`
          : `Reviewed ${files.length} file${files.length === 1 ? "" : "s"}. Everything looks clean.`,
      };
    }

    const findings: Array<Record<string, unknown>> = [];
    const fileSections = Array.from(
      userPrompt.matchAll(/--- FILE: ([^\n]+) ---\n([\s\S]*?)--- END FILE:/g)
    );

    // Parse natural-language focus rules from instructions.md / agent instructions
    const instrMatch = systemPrompt.match(/CUSTOM REVIEW & EXTENSION INSTRUCTIONS[^:]*:\n([\s\S]*)$/);
    const instrText = (instrMatch?.[1] || "").toLowerCase();

    for (const [, filePath, numberedBody] of fileSections) {
      if (filePath.toLowerCase().endsWith("instructions.md")) continue;
      const rawLines = numberedBody.split(/\r?\n/).map((l) => l.replace(/^\s*\d+\s*\|\s?/, ""));
      const rawContent = rawLines.join("\n");
      const lower = rawContent.toLowerCase();

      if (
        (rawContent.includes("malloc(") || rawContent.includes("new ")) &&
        filePath.endsWith(".cpp")
      ) {
        const mallocLine = rawLines.findIndex((l) => l.includes("malloc(")) + 1;
        const followedRule = instrText.includes("raii") || instrText.includes("malloc")
          ? " (Enforced via instructions.md)"
          : "";
        findings.push({
          file: filePath,
          line_start: mallocLine || 12,
          line_end: Math.min(rawLines.length, (mallocLine || 12) + 9),
          category: "memory_leak",
          severity: "critical",
          confidence: "certain",
          title: `Unfreed dynamic memory in early-return error branch${followedRule}`,
          explanation:
            "Heap buffer allocated with malloc() is not released before returning nullptr on malformed input, leaking memory on every invalid request.",
          suggested_fix:
            "    std::vector<char> buffer(length + 1024);\n    if (raw_data[0] == '\\0') {\n        std::cerr << \"Malformed payload detected!\\n\";\n        return nullptr;\n    }",
        });
      }

      if (
        (lower.includes("password") || lower.includes("secret") || lower.includes("token")) &&
        /=/.test(rawContent)
      ) {
        const lineIdx = rawLines.findIndex((l) => /GITHUB_ACCESS_TOKEN|API_SECRET_KEY|DATABASE_PASSWORD/i.test(l)) + 1;
        if (lineIdx > 0) {
          findings.push({
            file: filePath,
            line_start: lineIdx,
            line_end: lineIdx,
            category: "security",
            severity: "critical",
            confidence: "certain",
            title: "Credential stored as plaintext literal",
            explanation:
              "Hardcoded credentials in source control can be extracted from repository history and compromise external services.",
            suggested_fix: "DATABASE_PASSWORD = os.environ.get(\"DATABASE_PASSWORD\", \"\")",
          });
        }
      }

      if (rawContent.includes("except:")) {
        const lineIdx = rawLines.findIndex((l) => l.includes("except:")) + 1;
        findings.push({
          file: filePath,
          line_start: lineIdx || 16,
          line_end: Math.min(rawLines.length, (lineIdx || 16) + 3),
          category: "quality",
          severity: "high",
          confidence: "high",
          title: "Bare exception clause masks fatal connection faults",
          explanation:
            "Catching bare exceptions swallows KeyboardInterrupt, SystemExit, and hides root-cause database errors.",
          suggested_fix:
            "    except sqlite3.Error as err:\n        print(f\"Database lookup error: {err}\")\n        return []",
        });
      }

      // Enforce natural-language instructions.md checks
      if ((instrText.includes("key prop") || instrText.includes("accessible")) && filePath.endsWith(".jsx")) {
        const mapIdx = rawLines.findIndex((l) => /\.map\s*\(/.test(l));
        if (mapIdx !== -1 && !rawLines.slice(mapIdx, mapIdx + 4).join(" ").includes("key=")) {
          findings.push({
            file: filePath,
            line_start: mapIdx + 1,
            line_end: mapIdx + 1,
            category: "quality",
            severity: "medium",
            confidence: "high",
            title: "Missing explicit React key prop inside .map() list (instructions.md)",
            explanation: "Repository instructions require explicit key props on rendered JSX lists.",
            suggested_fix: "// Add key={item.id} on the outermost JSX element returned inside .map()",
          });
        }
      }
    }

    return { findings };
  }
}
