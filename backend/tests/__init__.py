import os

# Before anything imports `app`, which reads these once: they win over backend/.env, and nothing listens on port 1, so no test can reach a real database.
os.environ["DATABASE_URL"] = "postgresql://tests:tests@127.0.0.1:1/tests"
os.environ["JWT_SECRET_TOKEN"] = "tests-only-0123456789abcdef0123456789abcdef"
os.environ["BEHIND_CLOUDFLARE"] = "false"
