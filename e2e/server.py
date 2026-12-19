"""The whole site on one origin for the browser tests: the pages of web/, the backend (a checkout of quiz-backend,
QUIZ_BACKEND_DIR) on /api and /auth, and the fake Zitadel of the backend tests. Plain http on 127.0.0.1, so the
session cookie is sent without Secure (QUIZ_COOKIE_SECURE=0 is only accepted together with QUIZ_OIDC_ALLOW_HTTP=1).

    QUIZ_BACKEND_DIR=../quiz-backend DB_PORT=5432 python e2e/server.py      # http://127.0.0.1:8000

Test-only endpoints, never in the real site:
    GET /_e2e/user?sub=1&email=a@example.invalid&name=Anna   who signs in next (the real Zitadel asks the person)
    POST /_e2e/reset                                       empties every table
"""
import json
import mimetypes
import os
import sys
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(os.path.dirname(HERE), "web")
BACKEND = os.path.abspath(os.environ.get("QUIZ_BACKEND_DIR", os.path.join(os.path.dirname(HERE), "..", "quiz-backend")))
sys.path.insert(0, BACKEND)
DB = {"host": os.environ.get("DB_HOST", "127.0.0.1"), "port": int(os.environ.get("DB_PORT", "5432")),
      "dbname": os.environ.get("DB_NAME", "quiz"), "user": os.environ.get("DB_USER", "quiz"),
      "password": os.environ.get("DB_PASSWORD", "quiz")}
# the backend test helpers read their database from these, when imported
os.environ.update({"QUIZ_TEST_DB_HOST": DB["host"], "QUIZ_TEST_DB_PORT": str(DB["port"]), "QUIZ_TEST_DB_NAME": DB["dbname"],
                   "QUIZ_TEST_DB_USER": DB["user"], "QUIZ_TEST_DB_PASSWORD": DB["password"]})

import psycopg  # noqa: E402
from werkzeug.serving import run_simple  # noqa: E402

from quiz import config as config_mod  # noqa: E402
from quiz import create_app  # noqa: E402
from tests.conftest import TABLES, migrate_if_needed  # noqa: E402
from tests.fake_idp import FakeIdp  # noqa: E402

PORT = int(os.environ.get("E2E_PORT", "8000"))
BASE = f"http://127.0.0.1:{PORT}"
USERS = "anna@example.invalid,bruno@example.invalid"
ADMIN = "admin@example.invalid"
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/javascript", ".js")


def main():
    migrate_if_needed()
    idp = FakeIdp().start()
    cfg = config_mod.load({
        "QUIZ_BASE_URL": BASE, "QUIZ_ENV_LABEL": "e2e", "QUIZ_OIDC_ISSUER": idp.issuer, "QUIZ_OIDC_CLIENT_ID": idp.client_id,
        "QUIZ_OIDC_CLIENT_SECRET": idp.client_secret, "QUIZ_OIDC_ALLOW_HTTP": "1", "QUIZ_COOKIE_SECURE": "0",
        "QUIZ_ALLOWED_EMAILS": USERS, "QUIZ_ADMIN_EMAILS": ADMIN, "QUIZ_FOCUS_TOPICS": "rv.quantificatori",
        "DB_HOST": DB["host"], "DB_PORT": str(DB["port"]), "DB_NAME": DB["dbname"], "DB_USER": DB["user"],
        "DB_PASSWORD": DB["password"],
    })
    config_mod.check(cfg)
    api = create_app(cfg)

    def send(start, status, body, ctype="application/json", extra=()):
        start(status, [("Content-Type", ctype), ("Content-Length", str(len(body))), ("Cache-Control", "no-cache"), *extra])
        return [body]

    def site(environ, start):
        path = environ.get("PATH_INFO", "/")
        if path.startswith(("/api/", "/auth/")):
            return api(environ, start)
        if path == "/_e2e/user":
            q = dict(urllib.parse.parse_qsl(environ.get("QUERY_STRING", "")))
            idp.next_user = {"sub": q["sub"], "email": q["email"], "email_verified": True, "name": q.get("name") or q["sub"]}
            return send(start, "200 OK", b'{"ok": true}')
        if path == "/_e2e/reset" and environ["REQUEST_METHOD"] == "POST":
            with psycopg.connect(**DB, autocommit=True) as c:
                c.execute("TRUNCATE " + ", ".join(TABLES) + " RESTART IDENTITY CASCADE")
            return send(start, "200 OK", b'{"ok": true}')
        rel = os.path.normpath(urllib.parse.unquote(path).lstrip("/")) if path != "/" else "index.html"
        full = os.path.join(WEB, rel)
        if rel.startswith("..") or not os.path.isfile(full):
            full = os.path.join(WEB, "index.html")  # like nginx: try_files $uri /index.html
        with open(full, "rb") as f:
            body = f.read()
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        return send(start, "200 OK", body, ctype)

    print(json.dumps({"url": BASE, "issuer": idp.issuer}), flush=True)
    run_simple("127.0.0.1", PORT, site, threaded=True, use_reloader=False)


if __name__ == "__main__":
    main()
