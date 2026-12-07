import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const TARGET_EXTENSIONS = new Set([
  ".c", ".cpp", ".cc", ".cxx", ".h", ".hpp",
  ".py",
  ".js", ".jsx", ".ts", ".tsx",
  ".go", ".rs", ".java",
]);

export const DEFAULT_IGNORES = new Set([
  ".git", ".svn", ".hg",
  "node_modules", "vendor", "venv", ".venv", "env",
  "dist", "build", "target", "out", "bin", "obj",
  "__pycache__", ".pytest_cache", ".veriq_cache",
  ".idea", ".vscode",
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
]);

export class CodebaseIndexer {
  public readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  scanRepository(): { activeFiles: Record<string, string>; skippedFiles: string[] } {
    const activeFiles: Record<string, string> = {};
    const skippedFiles: string[] = [];

    const walk = (currentDir: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(currentDir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          if (DEFAULT_IGNORES.has(entry.name) || entry.name.startsWith(".")) {
            continue;
          }
          walk(fullPath);
        } else if (entry.isFile()) {
          const relPath = path.relative(this.rootDir, fullPath);
          const ext = path.extname(entry.name).toLowerCase();
          const pathParts = relPath.split(path.sep);

          if (!TARGET_EXTENSIONS.has(ext) || pathParts.some((part) => DEFAULT_IGNORES.has(part))) {
            skippedFiles.push(relPath);
            continue;
          }

          try {
            const stat = fs.statSync(fullPath);
            if (stat.size > 500 * 1024) {
              skippedFiles.push(relPath);
              continue;
            }
            const content = fs.readFileSync(fullPath, "utf-8");
            activeFiles[relPath] = content;
          } catch {
            skippedFiles.push(relPath);
          }
        }
      }
    };

    walk(this.rootDir);
    return { activeFiles, skippedFiles };
  }

  static computeFileHash(content: string): string {
    return crypto.createHash("sha256").update(content, "utf-8").digest("hex");
  }

  static estimateTokens(text: string): number {
    return Math.max(1, Math.floor(text.length / 4));
  }

  static generateProjectOutline(files: Record<string, string>): string {
    const lines = ["# Repository Architecture Outline:"];
    for (const filePath of Object.keys(files).sort()) {
      const lineCount = files[filePath].split(/\r?\n/).length;
      lines.push(`- ${filePath} (${lineCount} lines)`);
    }
    return lines.join("\n");
  }

  createChunks(
    files: Record<string, string>,
    maxChunkTokens: number = 14000
  ): Array<Record<string, string>> {
    const chunks: Array<Record<string, string>> = [];
    let currentChunk: Record<string, string> = {};
    let currentTokens = 0;

    const sortedPaths = Object.keys(files).sort();

    for (const filePath of sortedPaths) {
      const content = files[filePath];
      const fileTokens = CodebaseIndexer.estimateTokens(content);

      if (fileTokens > maxChunkTokens) {
        if (Object.keys(currentChunk).length > 0) {
          chunks.push(currentChunk);
          currentChunk = {};
          currentTokens = 0;
        }
        chunks.push({ [filePath]: content });
        continue;
      }

      if (currentTokens + fileTokens > maxChunkTokens && Object.keys(currentChunk).length > 0) {
        chunks.push(currentChunk);
        currentChunk = { [filePath]: content };
        currentTokens = fileTokens;
      } else {
        currentChunk[filePath] = content;
        currentTokens += fileTokens;
      }
    }

    if (Object.keys(currentChunk).length > 0) {
      chunks.push(currentChunk);
    }

    return chunks;
  }
}
