import json
import mimetypes
import os
import time
import urllib.parse
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from gemini_service import process_agent_payload

HOST = "127.0.0.1"
PORT = 8000
PROJECT_DIR = Path(__file__).resolve().parent
MAX_REQUEST_BYTES = 12 * 1024 * 1024
MAX_VERCEL_BODY_BYTES = 4 * 1024 * 1024
VERCEL_RATE_LIMIT = 30
VERCEL_RATE_WINDOW_SECONDS = 60
_vercel_rate_limits = {}
STATIC_EXTENSIONS = {
    ".css", ".html", ".ico", ".jpeg", ".jpg", ".js", ".json", ".mp3",
    ".png", ".svg", ".txt", ".webmanifest", ".webp", ".xml",
}
ALLOWED_ORIGINS = {
    "http://localhost:8000",
    "http://127.0.0.1:8000",
}


def load_local_env():
    env_file = PROJECT_DIR / ".env.local"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


load_local_env()


def _is_same_origin(environ, origin):
    if not origin:
        return False
    parsed_origin = urllib.parse.urlparse(origin)
    forwarded_host = environ.get("HTTP_X_FORWARDED_HOST", "")
    request_host = (
        forwarded_host or environ.get("HTTP_HOST", "")
    ).split(",")[0].strip().lower()
    trusted_hosts = {request_host} if request_host else set()
    for name in ("VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        vercel_host = os.environ.get(name, "").strip().lower()
        if vercel_host:
            trusted_hosts.add(vercel_host)
    secure_origin = parsed_origin.scheme == "https"
    local_dev_origin = (
        parsed_origin.scheme == "http"
        and parsed_origin.hostname in ("localhost", "127.0.0.1")
    )
    return bool(
        parsed_origin.netloc.lower() in trusted_hosts
        and (secure_origin or local_dev_origin)
        and not parsed_origin.path
    )


def _allow_vercel_request(ip_address):
    now = time.monotonic()
    if ip_address not in _vercel_rate_limits and len(_vercel_rate_limits) >= 1000:
        for key, (started_at, _) in list(_vercel_rate_limits.items()):
            if now - started_at >= VERCEL_RATE_WINDOW_SECONDS:
                del _vercel_rate_limits[key]
        if len(_vercel_rate_limits) >= 1000:
            return False
    started_at, count = _vercel_rate_limits.get(ip_address, (now, 0))
    if now - started_at >= VERCEL_RATE_WINDOW_SECONDS:
        started_at, count = now, 0
    if count >= VERCEL_RATE_LIMIT:
        return False
    _vercel_rate_limits[ip_address] = (started_at, count + 1)
    return True


def _wsgi_json(start_response, status, payload, origin=None, headers=None):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    response_headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-store"),
    ]
    if origin:
        response_headers.extend([
            ("Access-Control-Allow-Origin", origin),
            ("Vary", "Origin"),
        ])
    if headers:
        response_headers.extend(headers)
    start_response(
        "{} {}".format(status, HTTPStatus(status).phrase),
        response_headers,
    )
    return [body]


def _wsgi_api(environ, start_response, path):
    method = environ.get("REQUEST_METHOD", "GET").upper()
    origin = environ.get("HTTP_ORIGIN")
    same_origin = _is_same_origin(environ, origin)
    api_path = path.rstrip("/") or "/"

    if method == "OPTIONS":
        if not same_origin:
            return _wsgi_json(start_response, 403, {
                "error": "طلب غير مسموح من هذا الموقع."
            })
        start_response("204 No Content", [
            ("Access-Control-Allow-Origin", origin),
            ("Vary", "Origin"),
            ("Access-Control-Allow-Headers", "content-type"),
            ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
            ("Access-Control-Max-Age", "600"),
            ("Content-Length", "0"),
            ("Cache-Control", "no-store"),
        ])
        return [b""]

    if method == "GET" and api_path in (
        "/api/nezamko-agent",
        "/api/nezamko-agent/health",
    ):
        return _wsgi_json(start_response, 200, {
            "status": "ok",
            "mode": "vercel",
            "geminiConfigured": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
        }, origin if same_origin else None)

    if method != "POST" or api_path != "/api/nezamko-agent":
        return _wsgi_json(start_response, 404, {"error": "المسار غير موجود."})
    if not same_origin:
        return _wsgi_json(start_response, 403, {
            "error": "افتح سند من رابط الموقع نفسه لإرسال الطلب."
        })

    forwarded_for = environ.get("HTTP_X_FORWARDED_FOR", "")
    ip_address = forwarded_for.split(",")[-1].strip() or environ.get("REMOTE_ADDR", "")
    if not _allow_vercel_request(ip_address):
        return _wsgi_json(start_response, 429, {
            "error": "طلبات كثيرة خلال وقت قصير. انتظر دقيقة ثم حاول مجددًا."
        }, origin)

    try:
        content_length = int(environ.get("CONTENT_LENGTH", "0"))
    except ValueError:
        return _wsgi_json(start_response, 400, {
            "error": "حجم الطلب غير صالح."
        }, origin)
    if content_length <= 0 or content_length > MAX_VERCEL_BODY_BYTES:
        return _wsgi_json(start_response, 400, {
            "error": "حجم الطلب أكبر من المسموح."
        }, origin)

    try:
        request_body = environ["wsgi.input"].read(content_length)
        payload = json.loads(request_body.decode("utf-8"))
    except (KeyError, UnicodeDecodeError, json.JSONDecodeError, ValueError):
        return _wsgi_json(start_response, 400, {
            "error": "بيانات الطلب غير صالحة."
        }, origin)

    status, response = process_agent_payload(payload)
    return _wsgi_json(start_response, status, response, origin)


def application(environ, start_response):
    path = urllib.parse.unquote(environ.get("PATH_INFO", "/"))
    if path.startswith("/api/"):
        return _wsgi_api(environ, start_response, path)

    method = environ.get("REQUEST_METHOD", "GET").upper()
    if method not in ("GET", "HEAD"):
        return _wsgi_json(start_response, 405, {"error": "الطريقة غير مدعومة."})

    relative_path = path.lstrip("/") or "index.html"
    relative_parts = Path(relative_path).parts
    if any(part.startswith(".") for part in relative_parts):
        return _wsgi_json(start_response, 404, {"error": "الملف غير موجود."})
    file_path = (PROJECT_DIR / relative_path).resolve()
    try:
        file_path.relative_to(PROJECT_DIR)
    except ValueError:
        return _wsgi_json(start_response, 404, {"error": "الملف غير موجود."})
    if not file_path.is_file() or file_path.suffix.lower() not in STATIC_EXTENSIONS:
        return _wsgi_json(start_response, 404, {"error": "الملف غير موجود."})

    body = file_path.read_bytes()
    content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
    if file_path.suffix.lower() == ".webmanifest":
        content_type = "application/manifest+json"
    start_response("200 OK", [
        ("Content-Type", content_type),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-cache, no-store, must-revalidate"),
        ("X-Content-Type-Options", "nosniff"),
    ])
    return [b"" if method == "HEAD" else body]


app = application


class NezamkoHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if origin not in ALLOWED_ORIGINS:
            self.send_response(403)
            self.end_headers()
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Headers", "authorization, apikey, content-type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    def do_POST(self):
        origin = self.headers.get("Origin", "")
        if origin not in ALLOWED_ORIGINS:
            self.send_json(403, {"error": "طلب غير مسموح من هذا الموقع."})
            return

        if urllib.parse.urlparse(self.path).path != "/api/nezamko-agent":
            self.send_json(404, {"error": "المسار غير موجود."})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            if content_length <= 0 or content_length > MAX_REQUEST_BYTES:
                raise ValueError("الطلب طويل جدًا.")
            payload = json.loads(self.rfile.read(content_length).decode("utf-8"))
        except (json.JSONDecodeError, ValueError) as error:
            self.send_json(400, {"error": str(error)})
            return
        status, response = process_agent_payload(payload)
        self.send_json(status, response)

    def do_GET(self):
        if urllib.parse.urlparse(self.path).path in (
            "/api/nezamko-agent",
            "/api/nezamko-agent/health",
        ):
            self.send_json(200, {
                "status": "ok",
                "mode": "local",
                "geminiConfigured": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
            })
            return
        super().do_GET()


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), NezamkoHandler)
    server.daemon_threads = True
    print(f"Serving Nezamko locally at http://localhost:{PORT}")
    server.serve_forever()