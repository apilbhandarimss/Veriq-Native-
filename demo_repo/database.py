import sqlite3

# VULNERABILITY 1: SQL Injection via unsanitized string formatting
# VULNERABILITY 2: Resource leak (unclosed db connection)
# VULNERABILITY 3: Bare exception catching
def find_user_records(user_input: str):
    conn = sqlite3.connect("users.db")
    cursor = conn.cursor()

    try:
        # SQL Injection vulnerability
        query = f"SELECT * FROM users WHERE username = '{user_input}'"
        cursor.execute(query)
        rows = cursor.fetchall()
        return rows
    except:
        # Code smell: Bare exception masks interrupts and crashes silently
        print("Database lookup error occurred")
        return []
    # BUG: conn.close() is never called, leaving database file handle leaked!
