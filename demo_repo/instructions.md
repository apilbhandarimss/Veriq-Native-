# Project Instructions (Demo)

Agents, automated reviewers, and extensions read this file before evaluating any code in this repository.

## Architectural & Coding Conventions
- Keep all heap memory in C++ managed with RAII (`std::unique_ptr`, `std::vector`, `std::string`) so early returns cannot leak buffers.
- Ensure every SQLite connection is wrapped in a `with sqlite3.connect(...)` context manager and uses parameterized queries (`?` placeholders).
- Load secrets, API tokens, and database passwords exclusively from `os.environ` or secret configuration rather than literals.

## Executable Agent & Review Rules
- avoid: `malloc(` -> `std::vector<char> buffer` - Avoid raw malloc() in C++ code; use RAII containers instead
- forbid: `SELECT * FROM` -> `SELECT id, username FROM` - Avoid wildcard SELECT * queries; list explicit columns
- warn: `except:` -> `except sqlite3.Error as err:` - Never use bare except clauses in Python
- warn: `print(` -> `logger.info(` - Prefer structured logging over print() calls
