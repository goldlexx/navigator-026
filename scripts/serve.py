"""Public static demo, loopback only. No private backend required."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
import argparse
p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8092);a=p.parse_args()
root=Path(__file__).resolve().parents[1]/'site'
class DemoHandler(SimpleHTTPRequestHandler):
 def end_headers(self):
  self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; worker-src 'self' blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
  super().end_headers()

with ThreadingHTTPServer(('127.0.0.1',a.port),partial(DemoHandler,directory=str(root))) as server:
 print(f'Public demo: http://127.0.0.1:{server.server_port}/',flush=True)
 server.serve_forever()
