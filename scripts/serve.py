"""Public static demo, loopback only. No private backend required."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
import argparse
p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8092);a=p.parse_args()
root=Path(__file__).resolve().parents[1]/'site'
with ThreadingHTTPServer(('127.0.0.1',a.port),partial(SimpleHTTPRequestHandler,directory=str(root))) as server:
 print(f'Public demo: http://127.0.0.1:{a.port}/',flush=True)
 server.serve_forever()
