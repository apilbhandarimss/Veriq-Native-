import fs from "node:fs";
import path from "node:path";
import { Finding, normalizeFinding } from "./schemas.js";

interface CacheEntry {
  hash: string;
  findings: Finding[];
}

export class CacheManager {
  private cacheDir: string;
  private cacheFile: string;
  private cache: Map<string, CacheEntry> = new Map();

  constructor(cacheDir: string = process.env.VERIQ_CACHE_DIR || ".veriq_cache") {
    this.cacheDir = path.resolve(cacheDir);
    this.cacheFile = path.join(this.cacheDir, "findings_cache.json");
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.cacheFile)) {
      return;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.cacheFile, "utf-8")) as Record<string, CacheEntry>;
      for (const [k, v] of Object.entries(raw)) {
        if (v && typeof v.hash === "string" && Array.isArray(v.findings)) {
          this.cache.set(k, {
            hash: v.hash,
            findings: v.findings.map((f) => normalizeFinding(f as unknown as Record<string, unknown>)),
          });
        }
      }
    } catch {
      this.cache.clear();
    }
  }

  save(): void {
    try {
      fs.mkdirSync(this.cacheDir, { recursive: true });
      const obj: Record<string, CacheEntry> = {};
      for (const [k, v] of this.cache.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(this.cacheFile, JSON.stringify(obj, null, 2), "utf-8");
    } catch {
      // Ephemeral filesystem fallback: in-memory cache remains active
    }
  }

  getCachedFindings(relPath: string, fileHash: string): Finding[] | null {
    const entry = this.cache.get(relPath);
    if (entry && entry.hash === fileHash) {
      return entry.findings;
    }
    return null;
  }

  storeFindings(relPath: string, fileHash: string, findings: Finding[]): void {
    this.cache.set(relPath, {
      hash: fileHash,
      findings,
    });
  }
}
