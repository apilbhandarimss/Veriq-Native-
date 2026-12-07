# VULNERABILITY: Live hardcoded API keys and secrets in version control
import os

# Sensitive production API credential exposed in code
AWS_ACCESS_KEY_ID = "AKIAIOSFODNN7EXAMPLE"
GITHUB_ACCESS_TOKEN = "ghp_AbCdEf1234567890abcdefghijklmnopqrst"
DATABASE_PASSWORD = "SuperSecretProductionPassword2026!"

def get_auth_headers():
    return {
        "Authorization": f"Bearer {GITHUB_ACCESS_TOKEN}",
        "X-AWS-Key": AWS_ACCESS_KEY_ID,
    }
