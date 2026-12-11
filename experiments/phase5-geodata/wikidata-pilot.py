"""Explicit local Wikidata pilot. No network during imports or tests.

Raw CC0 structured entity responses stay separate from the ODbL search DB.
Entity responses are unverified attribute candidates, never mission evidence.
"""
import argparse
import email.utils
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import shutil
import sqlite3
import ssl
import socket
import sys
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

spec = importlib.util.spec_from_file_location("stage_osm", Path(__file__).with_name("stage-osm.py"))
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)
ENDPOINT = "https://www.wikidata.org/w/api.php"
QID = re.compile(r"Q[1-9][0-9]*\Z")
MAX_BYTES = 32 * 1024 * 1024
BATCH_SIZE = 50
PILOT_BATCHES = 2
MAX_ATTEMPTS = 3


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def write_json(path, data):
    with path.open("x", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


def plan_batches(qids):
    if any(not isinstance(q, str) or not QID.fullmatch(q) for q in qids):
        raise ValueError("invalid QID")
    if len(set(qids)) != len(qids):
        raise ValueError("duplicate QID")
    ordered = sorted(qids, key=lambda q: (len(q), q))
    return [ordered[i:i+BATCH_SIZE] for i in range(0, len(ordered), BATCH_SIZE)]


def request_url(qids):
    batches = plan_batches(qids)
    if len(batches) != 1:
        raise ValueError("one nonempty batch of at most 50 QIDs required")
    return ENDPOINT + "?" + urlencode(dict(action="wbgetentities", ids="|".join(batches[0]),
        props="info|labels|descriptions|aliases|claims", languages="ja|en",
        format="json", maxlag="5"))


def classify(qids, data):
    if not isinstance(data, dict) or "error" in data or not isinstance(data.get("entities"), dict):
        raise ValueError("invalid successful API response")
    entities = data["entities"]
    rows = []
    for q in qids:
        obj = entities.get(q)
        if not isinstance(obj, dict):
            status, revision = "unresolved", None
        elif "missing" in obj:
            status, revision = "missing", None
        elif obj.get("id") != q:
            status, revision = "identity-mismatch", None
        elif (obj.get("type") == "item" and type(obj.get("lastrevid")) is int
              and obj["lastrevid"] > 0):
            status, revision = "response-present-unverified", obj["lastrevid"]
        else:
            status, revision = "unresolved", None
        rows.append(dict(qid=q, status=status, revision=revision))
    # Do not silently promote redirected or unmatched entities.
    return rows, sorted(set(entities) - set(qids))


def retry_delay(header, attempt, now=None):
    delay = max(5, 5 * 2 ** (attempt-1))
    if header:
        try:
            seconds = float(header)
        except ValueError:
            value = email.utils.parsedate_to_datetime(header)
            seconds = value.timestamp() - (time.time() if now is None else now)
        if not math.isfinite(seconds):
            raise ValueError("invalid Retry-After")
        delay = max(delay, seconds)
    if delay > 120:
        raise RuntimeError("Retry-After exceeds pilot wait budget; stop without retry")
    return delay


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch_batch(qids, user_agent, opener=None, sleep=time.sleep):
    opener = opener or build_opener(NoRedirect())
    url = request_url(qids)
    for attempt in range(1, MAX_ATTEMPTS+1):
        retry = None
        reason = 'unclassified'
        try:
            with opener.open(Request(url, headers={"User-Agent": user_agent,
                    "Accept": "application/json"}), timeout=45) as response:
                if response.status != 200:
                    raise RuntimeError("unexpected status")
                raw = response.read(MAX_BYTES+1)
                if len(raw) > MAX_BYTES:
                    raise RuntimeError("response size limit exceeded")
                data = json.loads(raw)
                if isinstance(data, dict) and "error" in data:
                    if data["error"].get("code") in ("maxlag", "ratelimited"):
                        reason = "API "+data["error"]["code"]
                        retry = response.headers.get("Retry-After") or ""
                    else:
                        raise RuntimeError("API error; stop pilot")
                else:
                    rows, extra = classify(qids, data)
                    return raw, rows, extra, attempt
        except HTTPError as e:
            try:
                if e.code not in (429, 502, 503, 504):
                    raise RuntimeError("HTTP error "+str(e.code)) from None
                reason = "HTTP "+str(e.code)
                retry = e.headers.get("Retry-After") or ""
            finally:
                e.close()
        except (URLError, TimeoutError) as e:
            cause = e.reason if isinstance(e, URLError) else e
            if isinstance(cause, ssl.SSLCertVerificationError):
                reason = "TLS certificate verification failed (code "+str(cause.verify_code)+")"
            elif isinstance(cause, ssl.SSLError):
                reason = "TLS error"
            elif isinstance(cause, socket.gaierror):
                reason = "DNS resolution error (errno "+str(cause.errno)+")"
            elif isinstance(cause, TimeoutError):
                reason = "connection or read timeout"
            elif isinstance(cause, OSError):
                reason = "network OS error (errno "+str(cause.errno)+")"
            else:
                reason = "network URL error"
            retry = ""
        # Only controlled categories and numeric codes, not URLs, headers,
        # exception strings, credentials, API bodies or contact details.
        print(f"[attempt {attempt}/{MAX_ATTEMPTS}] {reason}",file=sys.stderr,flush=True)
        if retry is None or attempt == MAX_ATTEMPTS:
            raise RuntimeError("pilot request failed within retry budget: "+reason)
        delay = retry_delay(retry, attempt)
        print(f"[retry] wait {delay:g}s",file=sys.stderr,flush=True)
        sleep(delay)
    raise RuntimeError("unreachable")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("search_dir", type=Path)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument("--fetch-pilot", action="store_true",
                        help="explicitly make at most two sequential batches (100 QIDs)")
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[2]
    if not args.search_dir.is_absolute() or not args.output_dir.is_absolute():
        raise ValueError("absolute paths required")
    src = args.search_dir.resolve(strict=True)
    out = args.output_dir.parent.resolve(strict=True)/args.output_dir.name
    for x,y in [(repo,src),(repo,out),(src,out)]:
        stage.separate(x,y)
    if out.exists() or out.is_symlink() or shutil.disk_usage(out.parent).free < 1024**3:
        raise ValueError("new output directory and at least 1 GiB required")
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head = stage.run_git(repo,"rev-parse","HEAD")
    evidence = json.loads((repo/"experiments/phase5-geodata/node-search-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    report = stage.read_regular(src,"node-search-report.json")
    dbpath = stage.read_regular(src,"node-search.sqlite")
    if stage.file_hash(report)!=evidence["reportSha256"] or stage.file_hash(dbpath)!=evidence["sqliteSha256"]:
        raise ValueError("input differs from fixed uploaded search report or DB")
    stage.run_git(repo,"merge-base","--is-ancestor",evidence["head"],head)
    for suffix in ("-wal","-shm","-journal"):
        if Path(str(dbpath)+suffix).exists():
            raise ValueError("source database has sidecar")
    db = sqlite3.connect(dbpath.as_uri()+"?mode=ro",uri=True)
    try:
        db.execute("PRAGMA query_only=ON")
        rows = db.execute("SELECT qid,object_count FROM qid_candidate").fetchall()
    finally:
        db.close()
    if (len(rows)!=evidence["uniqueQids"] or any(type(n) is not int or n<=0 for _,n in rows)
        or sum(n for _,n in rows)!=evidence["qidSourceObjects"]):
        raise ValueError("QID catalogue differs from fixed evidence")
    batches = plan_batches([q for q,_ in rows])
    user_agent = os.environ.get("KEIHAN_WIKIDATA_USER_AGENT","")
    if args.fetch_pilot and (not user_agent.startswith("KeihanTagLab/") or
            not user_agent.isascii() or any(ord(c)<32 or ord(c)>126 for c in user_agent)
            or not re.search(r"\([^()]+\)",user_agent)):
        raise ValueError("set KEIHAN_WIKIDATA_USER_AGENT with project/version and your contact")
    out.mkdir(mode=0o700)
    start = time.monotonic()
    plan = dict(schema="phase5-wikidata-plan-v1",head=head,searchSha256=evidence["sqliteSha256"],
        searchReportSha256=evidence["reportSha256"],qidCount=len(rows),batchSize=BATCH_SIZE,
        batches=batches,pilotBatches=PILOT_BATCHES,endpoint=ENDPOINT,
        selection="first two numeric-ID ordered batches; not a representative sample",
        license="CC0-1.0",missionEligible=False)
    write_json(out/"plan.json",plan)
    summaries = []
    if args.fetch_pilot:
        for i, batch in enumerate(batches[:PILOT_BATCHES],1):
            print("[pilot "+str(i)+"/2] "+str(len(batch))+" QIDs",file=sys.stderr,flush=True)
            if i>1:
                time.sleep(5)
            raw, classified, extra, attempts = fetch_batch(batch,user_agent)
            name = f"batch-{i:03}.json"
            with (out/name).open("xb") as f:
                f.write(raw)
            counts = {}
            for row in classified:
                counts[row["status"]] = counts.get(row["status"],0)+1
            summaries.append(dict(batch=i,file=name,bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest(),
                retrievedAt=utc(),attempts=attempts,counts=counts,entities=classified,extraEntityKeys=extra))
    if stage.file_hash(report)!=evidence["reportSha256"] or stage.file_hash(dbpath)!=evidence["sqliteSha256"]:
        raise ValueError("source changed")
    summary=dict(schema="phase5-wikidata-pilot-v1",head=head,searchSha256=evidence["sqliteSha256"],
        planSha256=stage.file_hash(out/"plan.json"),qidCount=len(rows),plannedBatches=len(batches),
        fetchedBatches=len(summaries),requestedQids=sum(len(x["entities"]) for x in summaries),
        status="pilot-only" if args.fetch_pilot else "plan-only",missionEligible=False,
        batches=summaries,elapsedSeconds=round(time.monotonic()-start,3),
        limitations=["raw responses separate; no semantic verification, deduplication or POI eligibility",
                     "first 100 IDs are not a representative sample",
                     "revision is reported by API, no independent revision retrieval",
                     "no full catalogue fetch or resume implementation"])
    write_json(out/"pilot-report.json",summary)
    print(json.dumps({k:v for k,v in summary.items() if k!="batches"},ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
