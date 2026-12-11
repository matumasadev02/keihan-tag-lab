"""Compare logical rows of the fixed original identity DB and a new build."""
import importlib.util
import json
from pathlib import Path
import sqlite3
import sys

spec=importlib.util.spec_from_file_location("identity",Path(__file__).with_name("poi-identity-links.py"))
identity=importlib.util.module_from_spec(spec)
spec.loader.exec_module(identity)
stage=identity.stage

TABLES=(("osm_qid_link","kind,osm_id"),("qid_group","qid"),("poi_member_link","relation_id,ordinal"))


def compare(original,candidate):
    counts={}
    for table,order in TABLES:
        sql=f"SELECT * FROM {table} ORDER BY {order}"
        a=original.execute(sql).fetchall()
        b=candidate.execute(sql).fetchall()
        if a!=b:
            raise ValueError("logical rows differ: "+table)
        counts[table]=len(a)
    return counts


def main():
    if len(sys.argv)!=3:
        raise SystemExit("usage: python3 -B poi-identity-compare.py ABSOLUTE_ORIGINAL_DIR ABSOLUTE_NEW_DIR")
    repo=Path(__file__).resolve().parents[2]
    a,b=map(Path,sys.argv[1:])
    if not all(p.is_absolute() for p in (a,b)):
        raise ValueError("absolute paths required")
    a,b=a.resolve(strict=True),b.resolve(strict=True)
    for x,y in ((repo,a),(repo,b),(a,b)):
        stage.separate(x,y)
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    e=json.loads((repo/"experiments/phase5-geodata/identity-link-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    ap=stage.read_regular(a,"poi-identity-links.sqlite")
    bp=stage.read_regular(b,"poi-identity-links.sqlite")
    ar=stage.read_regular(a,"identity-link-report.json")
    br=stage.read_regular(b,"identity-link-report.json")
    def verify():
        original=json.loads(ar.read_text(encoding="utf-8"))
        candidate=json.loads(br.read_text(encoding="utf-8"))
        if any(original.get(k)!=v for k,v in e.items() if k!="evidenceBasis"):
            raise ValueError("original report mismatch")
        for k,v in e.items():
            if k not in ("evidenceBasis","head","sqliteSha256","sqliteBytes","elapsedSeconds","peakRssKiB") and candidate.get(k)!=v:
                raise ValueError("candidate report mismatch: "+k)
        if candidate["queryProfile"]["queryVariant"]!="indexed-exists":
            raise ValueError("expected indexed variant")
        stage.run_git(repo,"merge-base","--is-ancestor",candidate["head"],head)
        for path,report in ((ap,original),(bp,candidate)):
            if path.stat().st_size!=report["sqliteBytes"] or stage.file_hash(path)!=report["sqliteSha256"]:
                raise ValueError("DB hash mismatch")
            for suffix in ("-wal","-shm","-journal"):
                side=Path(str(path)+suffix)
                if side.exists() or side.is_symlink():
                    raise ValueError("source sidecar")
        return original,candidate,stage.file_hash(ar),stage.file_hash(br)
    before=verify()
    da=sqlite3.connect(ap.as_uri()+"?mode=ro",uri=True)
    db=sqlite3.connect(bp.as_uri()+"?mode=ro",uri=True)
    try:
        for d in (da,db):
            d.execute("PRAGMA query_only=ON")
            if d.execute("PRAGMA quick_check").fetchall()!=[("ok",)]:
                raise ValueError("integrity failure")
        counts=compare(da,db)
    finally:
        da.close()
        db.close()
    if verify()!=before:
        raise ValueError("input changed")
    original,candidate,arsha,brsha=before
    print(json.dumps(dict(schema="phase5-identity-comparison-v1",head=head,
        originalReportSha256=arsha,candidateReportSha256=brsha,
        originalSha256=original["sqliteSha256"],candidateSha256=candidate["sqliteSha256"],
        logicalRowCounts=counts,originalElapsedSeconds=original["elapsedSeconds"],
        candidateElapsedSeconds=candidate["elapsedSeconds"],queryProfile=candidate["queryProfile"],
        status="logical-rows-identical",missionEligible=False,
        limitations=["one historical and one new runtime; not a controlled benchmark",
                     "metadata and physical SQLite layout excluded from row equivalence"]),ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
