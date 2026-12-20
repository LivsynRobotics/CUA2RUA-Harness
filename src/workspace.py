"""Serve only the bundled simulation assets, for the lifetime of the app."""
import json, re, secrets, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent / 'sim'
PREFIX = '/' + secrets.token_hex(20) + '/'
TYPES = {'.js':'text/javascript', '.html':'text/html', '.css':'text/css',
         '.png':'image/png', '.jpg':'image/jpeg', '.json':'application/json',
         '.mp4':'video/mp4', '.bin':'application/octet-stream'}
FILES = {PREFIX + path.relative_to(ROOT).as_posix():path for path in ROOT.rglob('*')
         if path.is_file() and path.suffix in TYPES and not path.is_symlink()}

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        file = FILES.get(urlsplit(self.path).path)
        if not file or self.headers.get('Host') != host:
            return self.send_error(404)
        data = file.read_bytes()
        partial = file.suffix == '.mp4' and 'Range' in self.headers
        if partial:
            match = re.fullmatch(r'bytes=(\d+)-(\d*)', self.headers['Range'])
            if not match: return self.send_error(416)
            total = len(data)
            start, end = int(match[1]), min(int(match[2] or total-1), total-1)
            if start > end: return self.send_error(416)
            data = data[start:end+1]
        self.send_response(206 if partial else 200)
        if partial: self.send_header('Content-Range', f'bytes {start}-{end}/{total}')
        if file.suffix == '.mp4': self.send_header('Accept-Ranges','bytes')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Content-Type', TYPES[file.suffix])
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(data)

if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    host = '127.0.0.1:' + str(server.server_port)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(json.dumps({'url':'http://' + host + PREFIX + 'index.html'}),flush=True)
    sys.stdin.read()
