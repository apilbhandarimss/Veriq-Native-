#include <algorithm>
#include <chrono>
#include <cctype>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <map>
#include <regex>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#ifdef _WIN32
  #define NOMINMAX
  #include <winsock2.h>
  #include <ws2tcpip.h>
  using SocketHandle = SOCKET;
  #define CLOSE_SOCKET closesocket
#else
  #include <arpa/inet.h>
  #include <netinet/in.h>
  #include <sys/socket.h>
  #include <unistd.h>
  using SocketHandle = int;
  constexpr SocketHandle INVALID_SOCKET = -1;
  #define CLOSE_SOCKET close
#endif

namespace fs = std::filesystem;

namespace veriq {

struct Finding {
  std::string id;
  std::string file;
  int line_start = 1;
  int line_end = 1;
  std::string category;
  std::string severity;
  std::string confidence;
  std::string title;
  std::string explanation;
  std::string suggested_fix;
  std::string scanner;
  std::string extension_id;
  std::string extension_name;
};

struct ReviewReport {
  std::string repo_path;
  int scanned_files_count = 0;
  int skipped_files_count = 0;
  long long total_estimated_tokens = 0;
  std::string risk_level = "low";
  std::string reason;
  std::string summary;
  double duration_seconds = 0.0;
  std::vector<Finding> findings;
};

static const std::set<std::string> IGNORED_DIRS = {
  "node_modules", ".git", "dist", "build", "out", ".next",
  ".veriq_cache", "__pycache__", ".venv", "venv", "target", ".vs"
};

static const std::set<std::string> SUPPORTED_EXTS = {
  "c", "cc", "cpp", "cxx", "h", "hpp", "py", "js", "jsx", "ts", "tsx",
  "go", "rs", "java", "rb", "php", "sh", "md", "json", "yml", "yaml", "env"
};

static std::string toLower(std::string s) {
  std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
  return s;
}

static std::string trim(const std::string& s) {
  size_t a = 0;
  while (a < s.size() && std::isspace(static_cast<unsigned char>(s[a]))) ++a;
  size_t b = s.size();
  while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;
  return s.substr(a, b - a);
}

static std::string getExt(const fs::path& p) {
  std::string ext = p.extension().string();
  if (!ext.empty() && ext[0] == '.') ext.erase(0, 1);
  return toLower(ext);
}

static std::string escapeJson(const std::string& s) {
  std::ostringstream oss;
  for (unsigned char c : s) {
    switch (c) {
      case '"': oss << "\\\""; break;
      case '\\': oss << "\\\\"; break;
      case '\b': oss << "\\b"; break;
      case '\f': oss << "\\f"; break;
      case '\n': oss << "\\n"; break;
      case '\r': oss << "\\r"; break;
      case '\t': oss << "\\t"; break;
      default:
        if (c < 0x20) {
          oss << "\\u00" << std::hex << std::setw(2) << std::setfill('0') << static_cast<int>(c) << std::dec;
        } else {
          oss << static_cast<char>(c);
        }
    }
  }
  return oss.str();
}

static std::string escapeHtml(const std::string& s) {
  std::ostringstream oss;
  for (char c : s) {
    switch (c) {
      case '&': oss << "&amp;"; break;
      case '<': oss << "&lt;"; break;
      case '>': oss << "&gt;"; break;
      case '"': oss << "&quot;"; break;
      default: oss << c;
    }
  }
  return oss.str();
}

static std::vector<std::string> splitLines(const std::string& content) {
  std::vector<std::string> lines;
  std::string cur;
  for (size_t i = 0; i < content.size(); ++i) {
    if (content[i] == '\r') {
      if (i + 1 < content.size() && content[i + 1] == '\n') ++i;
      lines.push_back(cur);
      cur.clear();
    } else if (content[i] == '\n') {
      lines.push_back(cur);
      cur.clear();
    } else {
      cur.push_back(content[i]);
    }
  }
  lines.push_back(cur);
  return lines;
}

static std::vector<Finding> scanFile(const std::string& relPath, const std::string& content, const std::string& ext) {
  std::vector<Finding> out;
  const auto lines = splitLines(content);

  struct SecretRule {
    std::string name;
    std::regex re;
    std::string severity;
  };
  static const std::vector<SecretRule> secretRules = {
    {"AWS Access Key ID", std::regex("(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}"), "critical"},
    {"GitHub Personal Access Token", std::regex("gh[pousr]_[A-Za-z0-9_]{36,255}"), "critical"},
    {"Google API / Gemini Key", std::regex("AIza[0-9A-Za-z\\-_]{35}"), "critical"},
    {"Generic Private Key Header", std::regex("-----BEGIN (?:RSA|OPENSSH|DSA|EC|PGP)? PRIVATE KEY-----"), "critical"},
    {"Slack Bot/Webhook Token", std::regex("xox[baprs]-[0-9]{10,13}-[0-9]{10,13}-[a-zA-Z0-9]{24,32}"), "critical"},
    {"Hardcoded Password Assignment", std::regex("(?:password|passwd|pwd|secret_key|api_key)\\s*=\\s*['\"][^'\"]{8,}['\"]", std::regex::icase), "high"},
  };

  // 1. Secret Shield
  for (size_t i = 0; i < lines.size(); ++i) {
    int ln = static_cast<int>(i + 1);
    std::string stripped = toLower(trim(lines[i]));
    if (!stripped.empty() && stripped[0] == '#' &&
        (stripped.find("dummy") != std::string::npos || stripped.find("sample_only") != std::string::npos)) {
      continue;
    }
    for (const auto& rule : secretRules) {
      if (std::regex_search(lines[i], rule.re)) {
        out.push_back({
          "SEC-" + relPath + "-" + std::to_string(ln),
          relPath, ln, ln,
          "security", rule.severity, "certain",
          "Hardcoded Secret Detected: " + rule.name,
          "Line " + std::to_string(ln) + " matches " + rule.name + ". Move credentials out of source code.",
          "Move secret into environment variables or a secret vault (process.env / std::getenv / os.getenv).",
          "static-regex", "veriq.secret-shield", "Secret Shield"
        });
      }
    }
  }

  // 2. Python Essentials
  if (ext == "py") {
    static const std::regex reSqli("f[\"'](?:SELECT|INSERT|UPDATE|DELETE)\\b.*\\{.*\\}[\"']", std::regex::icase);
    static const std::regex reBareExcept("^\\s*except\\s*:\\s*(?:#.*)?$");
    static const std::regex reSqlite("=\\s*sqlite3\\.connect\\(");
    static const std::regex reOpen("=\\s*open\\(");
    static const std::regex reWith("^\\s*with\\s+");
    static const std::regex reMutable("def\\s+\\w+\\([^)]*=\\s*(\\[\\]|\\{\\})");
    static const std::regex rePrint("^\\s*print\\(");

    bool hasClose = content.find(".close()") != std::string::npos;
    for (size_t i = 0; i < lines.size(); ++i) {
      int ln = static_cast<int>(i + 1);
      std::string tr = trim(lines[i]);
      if (!tr.empty() && tr[0] == '#') continue;

      if (std::regex_search(lines[i], reSqli)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-sqli",
          relPath, ln, ln, "security", "critical", "high",
          "Potential SQL injection via formatted query string",
          "Interpolating values directly into SQL allows attackers to manipulate query logic.",
          "cursor.execute(\"SELECT * FROM users WHERE username = ?\", (user_input,))",
          "static-suggestion", "veriq.python-essentials", "Python Essentials"
        });
      }
      if (std::regex_match(lines[i], reBareExcept)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-except",
          relPath, ln, ln, "quality", "medium", "high",
          "Use specific exception type instead of bare except",
          "Bare except catches SystemExit and KeyboardInterrupt, hiding bugs.",
          "except Exception as err:",
          "static-suggestion", "veriq.python-essentials", "Python Essentials"
        });
      }
      if (std::regex_search(lines[i], reSqlite) && !hasClose) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-conn",
          relPath, ln, ln, "memory_leak", "medium", "high",
          "Database connection opened without closing or context manager",
          "Unclosed database connections leak file descriptors and lock SQLite writes.",
          "with sqlite3.connect(\"users.db\") as conn:\n    cursor = conn.cursor()",
          "static-suggestion", "veriq.python-essentials", "Python Essentials"
        });
      }
      if (std::regex_search(lines[i], reOpen) && !std::regex_search(lines[i], reWith)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-open",
          relPath, ln, ln, "memory_leak", "low", "medium",
          "Prefer 'with open(...)' context manager",
          "Using a context manager guarantees the file handle is closed even on exceptions.",
          "with open(path, 'r', encoding='utf-8') as f:",
          "static-suggestion", "veriq.python-essentials", "Python Essentials"
        });
      }
      if (std::regex_search(lines[i], reMutable)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-mutable",
          relPath, ln, ln, "quality", "medium", "high",
          "Avoid mutable default arguments in function signature",
          "Default list/dict arguments are shared across every call to the function.",
          "def fn(items=None):\n    items = [] if items is None else items",
          "static-suggestion", "veriq.python-essentials", "Python Essentials"
        });
      }
      if (std::regex_search(lines[i], rePrint)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-print",
          relPath, ln, ln, "quality", "info", "medium",
          "Replace print() with structured logging",
          "Use Python's logging module for levels and timestamps in production.",
          "logger.info(...)",
          "static-suggestion", "veriq.python-essentials", "Python Essentials"
        });
      }
    }
  }

  // 3. JS / TS Strict Guard
  if (ext == "js" || ext == "jsx" || ext == "ts" || ext == "tsx") {
    static const std::regex reVar("\\bvar\\s+\\w+");
    static const std::regex reEq("[^=!]==[^=]|[^!]!=[^=]");
    static const std::regex reXss("\\.innerHTML\\s*=|\\beval\\s*\\(");
    static const std::regex reEmptyCatch("catch\\s*\\([^)]*\\)\\s*\\{\\s*\\}");
    static const std::regex reConsole("^\\s*console\\.log\\(");

    for (size_t i = 0; i < lines.size(); ++i) {
      int ln = static_cast<int>(i + 1);
      std::string tr = trim(lines[i]);
      if (tr.rfind("//", 0) == 0 || tr.rfind("/*", 0) == 0) continue;

      if (std::regex_search(lines[i], reVar)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-var",
          relPath, ln, ln, "quality", "low", "high",
          "Prefer 'const' or 'let' instead of 'var'",
          "'var' is function-scoped and hoisted, causing subtle shadowing bugs.",
          "Use const or let",
          "static-suggestion", "veriq.ts-strict", "JS / TS Strict Guard"
        });
      }
      if (std::regex_search(lines[i], reEq)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-eq",
          relPath, ln, ln, "quality", "low", "medium",
          "Use strict equality (=== / !==)",
          "Loose equality performs implicit coercion.",
          "Replace == / != with === / !==",
          "static-suggestion", "veriq.ts-strict", "JS / TS Strict Guard"
        });
      }
      if (std::regex_search(lines[i], reXss)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-xss",
          relPath, ln, ln, "security", "high", "high",
          "Avoid unsafe DOM injection or eval()",
          "Direct innerHTML assignment or eval() exposes the app to XSS/code injection.",
          "Use .textContent or JSON.parse",
          "static-suggestion", "veriq.ts-strict", "JS / TS Strict Guard"
        });
      }
      if (std::regex_search(lines[i], reEmptyCatch)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-emptycatch",
          relPath, ln, ln, "quality", "medium", "high",
          "Empty catch block swallows errors silently",
          "Swallowing exceptions hides failures and leaves state inconsistent.",
          "Log or rethrow the caught error",
          "static-suggestion", "veriq.ts-strict", "JS / TS Strict Guard"
        });
      }
      if (std::regex_search(lines[i], reConsole)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-console",
          relPath, ln, ln, "quality", "info", "medium",
          "Debug console.log statement",
          "Remove leftover console.log calls before shipping.",
          "",
          "static-suggestion", "veriq.ts-strict", "JS / TS Strict Guard"
        });
      }
    }
  }

  // 4. C / C++ Memory & Safety
  if (ext == "c" || ext == "cpp" || ext == "cc" || ext == "cxx" || ext == "h" || ext == "hpp") {
    static const std::regex reAlloc("\\b(?:malloc|calloc|realloc)\\s*\\(", std::regex::icase);
    static const std::regex reFree("\\bfree\\s*\\(", std::regex::icase);
    static const std::regex reEarlyRet("\\breturn\\s+(?:nullptr|NULL|-1|false|0)\\s*;");
    static const std::regex reUnsafeC("\\b(?:strcpy|strcat|sprintf|gets)\\s*\\(");

    int allocCount = 0;
    int freeCount = 0;
    for (auto it = std::sregex_iterator(content.begin(), content.end(), reAlloc); it != std::sregex_iterator(); ++it) ++allocCount;
    for (auto it = std::sregex_iterator(content.begin(), content.end(), reFree); it != std::sregex_iterator(); ++it) ++freeCount;

    if (allocCount > freeCount) {
      out.push_back({
        "LEAK-" + relPath + "-malloc-asymmetry",
        relPath, 1, std::min(static_cast<int>(lines.size()), 30),
        "memory_leak", "high", "high",
        "Allocation / Deallocation Asymmetry Detected",
        "File contains " + std::to_string(allocCount) + " heap allocation calls but only " + std::to_string(freeCount) + " free() calls. Prefer RAII (std::unique_ptr / std::vector).",
        "std::unique_ptr<T> item = std::make_unique<T>();",
        "static-analyzer", "veriq.cpp-memory", "C/C++ Memory & Safety"
      });
    } else if (allocCount > 0) {
      int allocLine = -1;
      int braceDepth = 0;
      int allocDepth = 0;
      bool sawFree = false;
      for (size_t i = 0; i < lines.size(); ++i) {
        int ln = static_cast<int>(i + 1);
        std::string tr = trim(lines[i]);
        if (tr.rfind("//", 0) == 0) continue;
        if (allocLine == -1 && std::regex_search(lines[i], reAlloc)) {
          allocLine = ln;
          allocDepth = braceDepth;
          sawFree = false;
        }
        if (allocLine != -1 && std::regex_search(lines[i], reFree)) {
          sawFree = true;
        }
        if (allocLine != -1 && !sawFree && ln > allocLine && std::regex_search(tr, reEarlyRet)) {
          out.push_back({
            "LEAK-" + relPath + "-" + std::to_string(ln) + "-early-return",
            relPath, allocLine, ln,
            "memory_leak", "high", "high",
            "Heap allocation leaked on early return path",
            "Memory allocated on line " + std::to_string(allocLine) + " is not freed before returning on line " + std::to_string(ln) + ".",
            "std::vector<char> buffer(length + 1024);",
            "static-analyzer", "veriq.cpp-memory", "C/C++ Memory & Safety"
          });
          allocLine = -1;
        }
        for (char ch : lines[i]) {
          if (ch == '{') ++braceDepth;
          else if (ch == '}') {
            braceDepth = std::max(0, braceDepth - 1);
            if (allocLine != -1 && braceDepth < allocDepth) allocLine = -1;
          }
        }
      }
    }

    for (size_t i = 0; i < lines.size(); ++i) {
      int ln = static_cast<int>(i + 1);
      if (std::regex_search(lines[i], reUnsafeC)) {
        out.push_back({
          "IMP-" + relPath + "-" + std::to_string(ln) + "-unsafe-cstr",
          relPath, ln, ln,
          "security", "high", "high",
          "Unsafe unbounded C string function",
          "strcpy/strcat/sprintf/gets do not check destination buffer bounds and can cause buffer overflows.",
          "Use bounded equivalents (strncpy, snprintf) or std::string",
          "static-suggestion", "veriq.cpp-memory", "C/C++ Memory & Safety"
        });
      }
    }
  }

  // 5. TODO / FIXME Tracker
  static const std::regex reTodo("(?:#|//|/\\*)\\s*(?:TODO|FIXME)\\b", std::regex::icase);
  for (size_t i = 0; i < lines.size(); ++i) {
    int ln = static_cast<int>(i + 1);
    if (std::regex_search(lines[i], reTodo)) {
      out.push_back({
        "IMP-" + relPath + "-" + std::to_string(ln) + "-todo",
        relPath, ln, ln,
        "quality", "info", "certain",
        "Pending TODO / FIXME marker",
        trim(lines[i]),
        "",
        "static-suggestion", "veriq.todo-tracker", "TODO & FIXME Tracker"
      });
    }
  }

  return out;
}

static ReviewReport runOfflineReview(const fs::path& targetRoot) {
  const auto t0 = std::chrono::steady_clock::now();
  ReviewReport report;
  std::error_code ec;
  fs::path absRoot = fs::weakly_canonical(targetRoot, ec);
  if (ec) absRoot = fs::absolute(targetRoot, ec);
  report.repo_path = absRoot.string();

  std::vector<fs::path> filesToScan;
  for (auto it = fs::recursive_directory_iterator(absRoot, fs::directory_options::skip_permission_denied, ec);
       it != fs::recursive_directory_iterator(); ++it) {
    const fs::path p = it->path();
    const std::string name = p.filename().string();
    if (it->is_directory(ec)) {
      if ((!name.empty() && name[0] == '.') || IGNORED_DIRS.count(name)) {
        it.disable_recursion_pending();
      }
      continue;
    }
    if (!it->is_regular_file(ec)) continue;
    if (!name.empty() && name[0] == '.') {
      ++report.skipped_files_count;
      continue;
    }
    std::string ext = getExt(p);
    if (!SUPPORTED_EXTS.count(ext)) {
      ++report.skipped_files_count;
      continue;
    }
    auto fsize = it->file_size(ec);
    if (ec || fsize > 512 * 1024) {
      ++report.skipped_files_count;
      continue;
    }
    filesToScan.push_back(p);
  }

  std::sort(filesToScan.begin(), filesToScan.end());

  for (const auto& fullPath : filesToScan) {
    std::ifstream in(fullPath, std::ios::in | std::ios::binary);
    if (!in) {
      ++report.skipped_files_count;
      continue;
    }
    std::ostringstream buf;
    buf << in.rdbuf();
    std::string content = buf.str();
    if (content.find('\0') != std::string::npos) {
      ++report.skipped_files_count;
      continue;
    }

    std::string rel = fs::relative(fullPath, absRoot, ec).generic_string();
    if (rel.empty()) rel = fullPath.filename().string();
    report.total_estimated_tokens += static_cast<long long>((content.size() + 3) / 4);
    ++report.scanned_files_count;

    auto fileFindings = scanFile(rel, content, getExt(fullPath));
    report.findings.insert(report.findings.end(), fileFindings.begin(), fileFindings.end());
  }

  int critCount = 0, highCount = 0, medCount = 0;
  for (const auto& f : report.findings) {
    if (f.severity == "critical") ++critCount;
    else if (f.severity == "high") ++highCount;
    else if (f.severity == "medium") ++medCount;
  }

  if (critCount > 0) report.risk_level = "critical";
  else if (highCount >= 2) report.risk_level = "high";
  else if (highCount > 0 || medCount > 0) report.risk_level = "medium";
  else report.risk_level = "low";

  report.reason = "Offline C++17 deterministic scan (" + std::to_string(critCount) + " critical, " +
                  std::to_string(highCount) + " high, " + std::to_string(medCount) + " medium findings).";
  report.summary = "Scanned " + std::to_string(report.scanned_files_count) + " files locally at $0 token cost using Veriq Native C++17.";

  const auto t1 = std::chrono::steady_clock::now();
  report.duration_seconds = std::chrono::duration<double>(t1 - t0).count();
  return report;
}

static std::string renderJsonReport(const ReviewReport& r) {
  std::ostringstream oss;
  oss << std::fixed << std::setprecision(4);
  oss << "{\n";
  oss << "  \"repo_path\": \"" << escapeJson(r.repo_path) << "\",\n";
  oss << "  \"scanned_files_count\": " << r.scanned_files_count << ",\n";
  oss << "  \"skipped_files_count\": " << r.skipped_files_count << ",\n";
  oss << "  \"total_estimated_tokens\": " << r.total_estimated_tokens << ",\n";
  oss << "  \"duration_seconds\": " << r.duration_seconds << ",\n";
  oss << "  \"triage\": {\n";
  oss << "    \"risk_level\": \"" << escapeJson(r.risk_level) << "\",\n";
  oss << "    \"reason\": \"" << escapeJson(r.reason) << "\",\n";
  oss << "    \"plain_english_summary\": \"" << escapeJson(r.summary) << "\"\n";
  oss << "  },\n";
  oss << "  \"findings\": [\n";
  for (size_t i = 0; i < r.findings.size(); ++i) {
    const auto& f = r.findings[i];
    oss << "    {\n";
    oss << "      \"id\": \"" << escapeJson(f.id) << "\",\n";
    oss << "      \"file\": \"" << escapeJson(f.file) << "\",\n";
    oss << "      \"line_start\": " << f.line_start << ",\n";
    oss << "      \"line_end\": " << f.line_end << ",\n";
    oss << "      \"category\": \"" << escapeJson(f.category) << "\",\n";
    oss << "      \"severity\": \"" << escapeJson(f.severity) << "\",\n";
    oss << "      \"confidence\": \"" << escapeJson(f.confidence) << "\",\n";
    oss << "      \"title\": \"" << escapeJson(f.title) << "\",\n";
    oss << "      \"explanation\": \"" << escapeJson(f.explanation) << "\",\n";
    oss << "      \"suggested_fix\": \"" << escapeJson(f.suggested_fix) << "\",\n";
    oss << "      \"scanner\": \"" << escapeJson(f.scanner) << "\",\n";
    oss << "      \"extension_id\": \"" << escapeJson(f.extension_id) << "\",\n";
    oss << "      \"extension_name\": \"" << escapeJson(f.extension_name) << "\"\n";
    oss << "    }" << (i + 1 < r.findings.size() ? "," : "") << "\n";
  }
  oss << "  ]\n";
  oss << "}\n";
  return oss.str();
}

static std::string renderMarkdownReport(const ReviewReport& r) {
  std::ostringstream oss;
  oss << "# Veriq Native C++ Review Report\n\n";
  oss << "- **Repository:** `" << r.repo_path << "`\n";
  oss << "- **Scanned Files:** " << r.scanned_files_count << " (skipped " << r.skipped_files_count << ")\n";
  oss << "- **Estimated Tokens:** ~" << r.total_estimated_tokens << "\n";
  oss << "- **Risk Level:** `" << toLower(r.risk_level) << "`\n";
  oss << "- **Duration:** " << std::fixed << std::setprecision(3) << r.duration_seconds << "s\n\n";
  oss << "## Summary\n\n" << r.reason << "\n\n";
  oss << "## Findings (" << r.findings.size() << ")\n\n";
  if (r.findings.empty()) {
    oss << "No issues detected.\n";
  } else {
    for (const auto& f : r.findings) {
      oss << "### [" << f.severity << "] " << f.title << "\n";
      oss << "- **Location:** `" << f.file << ":" << f.line_start << "-" << f.line_end << "`\n";
      oss << "- **Category:** `" << f.category << "` · **Rule:** " << f.extension_name << "\n";
      oss << "- **Details:** " << f.explanation << "\n";
      if (!f.suggested_fix.empty()) {
        oss << "- **Suggested Fix:**\n```\n" << f.suggested_fix << "\n```\n";
      }
      oss << "\n";
    }
  }
  return oss.str();
}

static std::string renderStandaloneHtml(const ReviewReport& r) {
  std::ostringstream rows;
  for (const auto& f : r.findings) {
    rows << "<div class='card sev-" << escapeHtml(f.severity) << "'>"
         << "<div class='row'><span class='badge'>" << escapeHtml(f.severity) << "</span>"
         << "<strong>" << escapeHtml(f.title) << "</strong>"
         << "<span class='loc'>" << escapeHtml(f.file) << ":" << f.line_start << "</span></div>"
         << "<p class='exp'>" << escapeHtml(f.explanation) << "</p>";
    if (!f.suggested_fix.empty()) {
      rows << "<pre class='fix'>" << escapeHtml(f.suggested_fix) << "</pre>";
    }
    rows << "</div>";
  }

  std::ostringstream html;
  html << "<!DOCTYPE html><html lang='en'><head><meta charset='UTF-8'><title>Veriq Native C++</title>"
       << "<style>"
       << "body{margin:0;background:#131519;color:#e8eaef;font-family:system-ui,-apple-system,sans-serif;padding:24px;line-height:1.5}"
       << ".wrap{max-width:1040px;margin:0 auto}"
       << ".hdr{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #272b35;padding-bottom:16px;margin-bottom:20px}"
       << ".meta{color:#9da4b4;font-size:13px}"
       << ".card{background:#181a20;border:1px solid #272b35;border-left:4px solid #6c7385;border-radius:6px;padding:14px 16px;margin-bottom:12px}"
       << ".sev-critical{border-left-color:#f87171}.sev-high{border-left-color:#fb923c}.sev-medium{border-left-color:#fbbf24}.sev-low,.sev-info{border-left-color:#4ade80}"
       << ".row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}"
       << ".badge{text-transform:uppercase;font-size:11px;font-weight:700;padding:2px 7px;border-radius:4px;background:#262a34}"
       << ".loc{margin-left:auto;font-family:monospace;font-size:12px;color:#9da4b4}"
       << ".exp{color:#c7ccd8;font-size:13px;margin:8px 0 0}"
       << ".fix{background:#111318;border:1px solid #272b35;padding:10px;border-radius:4px;overflow:auto;font-size:12px;margin:10px 0 0}"
       << "</style></head><body><div class='wrap'>"
       << "<div class='hdr'><div><h2 style='margin:0'>Veriq Native C++17 Offline Reviewer</h2>"
       << "<div class='meta'>" << escapeHtml(r.repo_path) << " · " << r.scanned_files_count << " files · Risk: " << escapeHtml(r.risk_level)
       << " · " << std::fixed << std::setprecision(3) << r.duration_seconds << "s</div></div>"
       << "<a href='/api/report' style='color:#e8eaef;font-size:13px'>JSON Report</a></div>"
       << rows.str()
       << "</div></body></html>";
  return html.str();
}

static int runHttpServer(const fs::path& targetRoot, int port) {
#ifdef _WIN32
  WSADATA wsaData;
  if (WSAStartup(MAKEWORD(2, 2), &wsaData) != 0) {
    std::cerr << "WSAStartup failed.\n";
    return 1;
  }
#endif
  SocketHandle serverFd = socket(AF_INET, SOCK_STREAM, 0);
  if (serverFd == INVALID_SOCKET) {
    std::cerr << "Failed to create socket.\n";
    return 1;
  }

  int opt = 1;
  setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));

  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  addr.sin_port = htons(static_cast<uint16_t>(port));

  if (bind(serverFd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) < 0) {
    std::cerr << "Failed to bind 127.0.0.1:" << port << "\n";
    CLOSE_SOCKET(serverFd);
    return 1;
  }
  if (listen(serverFd, 16) < 0) {
    std::cerr << "Failed to listen.\n";
    CLOSE_SOCKET(serverFd);
    return 1;
  }

  std::cout << "[Veriq Native C++17] Offline UI serving at http://127.0.0.1:" << port << "\n";
  std::cout.flush();

  while (true) {
    SocketHandle client = accept(serverFd, nullptr, nullptr);
    if (client == INVALID_SOCKET) continue;

    char reqBuf[4096];
    int n = recv(client, reqBuf, sizeof(reqBuf) - 1, 0);
    std::string reqStr = n > 0 ? std::string(reqBuf, n) : "";

    ReviewReport report = runOfflineReview(targetRoot);
    std::string body;
    std::string contentType = "text/html; charset=utf-8";
    if (reqStr.rfind("GET /api/report", 0) == 0) {
      body = renderJsonReport(report);
      contentType = "application/json; charset=utf-8";
    } else {
      body = renderStandaloneHtml(report);
    }

    std::ostringstream resp;
    resp << "HTTP/1.1 200 OK\r\n"
         << "Content-Type: " << contentType << "\r\n"
         << "Content-Length: " << body.size() << "\r\n"
         << "Connection: close\r\n\r\n"
         << body;
    std::string rawResp = resp.str();
    send(client, rawResp.data(), static_cast<int>(rawResp.size()), 0);
    CLOSE_SOCKET(client);
  }

  CLOSE_SOCKET(serverFd);
#ifdef _WIN32
  WSACleanup();
#endif
  return 0;
}

}  // namespace veriq

int main(int argc, char* argv[]) {
  fs::path target = ".";
  bool wantJson = false;
  bool wantMarkdown = false;
  bool wantServe = false;
  int servePort = 3000;

  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    if (arg == "--json") {
      wantJson = true;
    } else if (arg == "--markdown" || arg == "--md") {
      wantMarkdown = true;
    } else if (arg == "--serve") {
      wantServe = true;
      if (i + 1 < argc && std::isdigit(static_cast<unsigned char>(argv[i + 1][0]))) {
        servePort = std::stoi(argv[++i]);
      }
    } else if (arg == "-h" || arg == "--help") {
      std::cout << "Veriq Native C++17 Offline Code Reviewer\n"
                << "Usage: veriq_native [folder] [--json | --markdown | --serve [port]]\n";
      return 0;
    } else {
      target = arg;
    }
  }

  if (!fs::exists(target) || !fs::is_directory(target)) {
    std::cerr << "Error: Directory does not exist: " << target << "\n";
    return 1;
  }

  if (wantServe) {
    return veriq::runHttpServer(target, servePort);
  }

  const auto report = veriq::runOfflineReview(target);
  if (wantJson) {
    std::cout << veriq::renderJsonReport(report);
  } else if (wantMarkdown) {
    std::cout << veriq::renderMarkdownReport(report);
  } else {
    std::cout << "Veriq Native C++17 Offline Scan — " << report.repo_path << "\n"
              << "Files scanned: " << report.scanned_files_count
              << " | Risk: " << report.risk_level
              << " | Findings: " << report.findings.size()
              << " | Time: " << std::fixed << std::setprecision(3) << report.duration_seconds << "s\n\n";
    for (const auto& f : report.findings) {
      std::cout << "[" << f.severity << "] " << f.file << ":" << f.line_start << " — " << f.title << "\n"
                << "  " << f.explanation << "\n";
    }
  }
  return 0;
}
