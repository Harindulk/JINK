"""Dev server: serves the project on 127.0.0.1:8080 without caching.
The stock `python3 -m http.server` keeps a listen backlog of 5, so a page that requests ~30 scripts at once
sometimes gets a connection reset and a missing script; this one queues more and threads every request.
Dev only: POST /__shot?name=<name> with a PNG body saves it to docs/itch/<name>.png (screenshots for the itch page);
nothing else can be written, and the server only listens on 127.0.0.1."""
import http.server, os, re, socketserver, sys, urllib.parse

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'docs', 'itch')

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass

    def do_POST(self):
        url = urllib.parse.urlparse(self.path)
        name = urllib.parse.parse_qs(url.query).get('name', [''])[0]
        size = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(size) if 0 < size < 20_000_000 else b''
        if url.path != '/__shot' or not re.fullmatch(r'[a-z0-9-]{1,40}', name) or not body.startswith(b'\x89PNG'):
            self.send_response(400)
            self.end_headers()
            return
        os.makedirs(SHOTS, exist_ok=True)
        with open(os.path.join(SHOTS, name + '.png'), 'wb') as f:
            f.write(body)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'saved')

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 128

Server(('127.0.0.1', PORT), Handler).serve_forever()
