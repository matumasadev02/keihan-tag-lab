"""Loopback-only offline point viewer for research snapshots."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler,HTTPServer
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import parse_qs,urlsplit

BASE=Path(__file__).resolve().parent
REPO=BASE.parents[1]
STATIONS=REPO/"data/keihan-3way/stations.json"
CLI=BASE/"geodata-inspect.py"
MAX_QUERY=2048
ASSETS={"/":("geodata-viewer.html","text/html; charset=utf-8"),
        "/viewer.js":("geodata-viewer.js","text/javascript; charset=utf-8")}


def stations():
    expected=json.loads((BASE/"acquisition-evidence-2026-12-11.json").read_text(encoding="utf-8"))["source"]["stationSha256"]
    raw=STATIONS.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expected:
        raise ValueError("station file differs")
    rows=json.loads(raw)
    if len(rows)!=59 or len({x["id"] for x in rows})!=59:
        raise ValueError("station count differs")
    return [{k:s[k] for k in ("id","name","lat","lng")} for s in rows]


def near_args(query,station_ids):
    if len(query)>MAX_QUERY:
        raise ValueError("query too long")
    q=parse_qs(query,keep_blank_values=True,strict_parsing=True,max_num_fields=5)
    if set(q)-{"station","radius","keyword","tag","limit"} or any(len(v)!=1 for v in q.values()):
        raise ValueError("invalid query fields")
    def value(key,default=""):
        return q.get(key,[default])[0]
    sid=value("station","jr_kyoto")
    if sid not in station_ids:
        raise ValueError("unknown station")
    radius=value("radius","1000")
    limit=value("limit","100")
    if not radius.isascii() or not radius.isdecimal() or not 1<=int(radius)<=5000:
        raise ValueError("radius must be 1..5000")
    if not limit.isascii() or not limit.isdecimal() or not 1<=int(limit)<=500:
        raise ValueError("limit must be 1..500")
    argv=["near","--station",sid,"--radius",radius,"--limit",limit]
    keyword=value("keyword").strip()
    tag=value("tag").strip()
    if len(keyword)>80 or any(ord(c)<32 for c in keyword):
        raise ValueError("invalid keyword")
    if tag and (len(tag)>100 or not re.fullmatch(r"[A-Za-z0-9_:]+=[^=\x00-\x1f]+",tag)):
        raise ValueError("invalid tag")
    if keyword:
        argv.extend(("--keyword="+keyword,))
    if tag:
        argv.extend(("--tag="+tag,))
    return argv


class Handler(BaseHTTPRequestHandler):
    def send_bytes(self,body,kind,status=200):
        self.send_response(status)
        self.send_header("Content-Type",kind)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def send_json(self,value,status=200):
        self.send_bytes(json.dumps(value,ensure_ascii=False).encode(),"application/json; charset=utf-8",status)

    def do_GET(self):
        host="127.0.0.1:"+str(self.server.server_port)
        if self.headers.get("Host")!=host or self.headers.get("Origin") not in (None,"http://"+host):
            self.send_json({"error":"local origin required"},403)
            return
        try:
            url=urlsplit(self.path)
            if url.scheme or url.netloc or url.fragment:
                raise ValueError("invalid local URL")
            if url.path in ASSETS and not url.query:
                file,kind=ASSETS[url.path]
                self.send_bytes((BASE/file).read_bytes(),kind)
            elif url.path=="/api/stations" and not url.query:
                self.send_json({"stations":self.server.station_rows,"missionEligible":False})
            elif url.path=="/api/near":
                argv=near_args(url.query,{s["id"] for s in self.server.station_rows})
                proc=subprocess.run([sys.executable,"-B",str(CLI),"--root",str(self.server.root),*argv],
                    cwd=REPO,capture_output=True,text=True,timeout=45,check=True)
                result=json.loads(proc.stdout)
                if result.get("missionEligible") is not False or not isinstance(result.get("results"),list):
                    raise ValueError("unexpected CLI response")
                self.send_json(result)
            else:
                self.send_json({"error":"not found"},404)
        except ValueError as exc:
            self.send_json({"error":str(exc)},400)
        except (OSError,subprocess.SubprocessError):
            self.send_json({"error":"local inspection failed; check fixed files and CLI in WSL"},503)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=Path.home()/"keihan-tag-geodata")
    p.add_argument("--port",type=int,default=8765)
    args=p.parse_args()
    if not 1024<=args.port<=65535 or not CLI.is_file():
        p.error("valid port and integrated geodata-inspect.py required")
    root=args.root.resolve(strict=True)
    if not root.is_dir():
        p.error("root must be a directory")
    with HTTPServer(("127.0.0.1",args.port),Handler) as server:
        server.station_rows=stations()
        server.root=root
        print("http://127.0.0.1:"+str(args.port),flush=True)
        print("Local research only; Ctrl-C to stop.",flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__=="__main__":
    main()
