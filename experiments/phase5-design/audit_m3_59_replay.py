"""Independent arithmetic/consistency audit of the submitted M3 replay JSON.

Does not import the producer, replay the engine, or prove the execution HEAD.
"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
from statistics import median

CASES = ["all", "first", "empty", "invalid", "unavailable", "cost-limit"]
CATALOGUES = ["fixed", "expanded"]
FIELDS = ["internalStatus", "publicOutput", "nextSeed", "verifiedCount", "metricNodes", "totalNodes"]

def require(ok, label):
    if not ok:
        raise ValueError(label)

def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

def digest(value):
    return sha256(compact(value).encode("utf-8")).hexdigest()

def audit(raw):
    d = json.loads(raw)
    p = d["plan"]
    require(d["schema"] == p["schema"] == "phase5-m3-59-replay-v1", "schema")
    require(p == {"schema": d["schema"], "finalLocked": True, "seed": 100054,
                  "profiles": ["reference", "original"], "teams": [2, 3],
                  "offsets": [1, 600], "window": 600, "catalogues": CATALOGUES,
                  "cases": CASES}, "plan")
    require(digest(p) == d["planHash"], "plan hash")
    require(d["environment"] == {"node": "v22.14.0", "platform": "linux", "arch": "x64"}, "environment")
    require(d["adoption"] == "offline-replay-only", "adoption")
    expected_matches = {(a,t) for a in p["profiles"] for t in p["teams"]}
    require(len(d["matches"]) == 4 and {(m["profile"],m["teamCount"]) for m in d["matches"]} == expected_matches, "matches")
    require(all(m["normal"] is True and m["kind"] == "normal" and m["innings"] == m["teamCount"] for m in d["matches"]), "normal matches")
    expected = {(a,t,i,o,c) for a,t in expected_matches for i in range(1,t+1) for o in p["offsets"] for c in CATALOGUES}
    records = d["records"]
    key = lambda r: tuple(r[k] for k in ("profile","teamCount","inning","offset","catalogue"))
    require(len(records) == len(expected) and {key(r) for r in records} == expected, "record coverage")
    require(all(r["status"] == "compared" for r in records), "uncompared record")
    equality, empty = 0, 0
    for r in records:
        c = r["comparison"]
        q = c["request"]
        ids = q["candidateIds"]
        require(q["schema"] == "phase5-m3-replay-v1" and set(q) == {"schema","slot","at","deadline","candidateIds"} and q["slot"] == 0 and q["deadline"] - q["at"] == 600, "request")
        require(ids == sorted(set(ids)) and len(ids) <= 64 and digest(q) == c["requestHash"], "request hash or IDs")
        require([x["case"] for x in c["rows"]] == CASES, "case coverage")
        if r["catalogue"] == "expanded":
            e = r["expanded"]
            require(e["kind"] == "complete" and digest(e["templates"]) == r["catalogueHash"] and sorted(t["id"] for t in e["templates"]) == ids, "expanded catalogue")
        else:
            require(r["expanded"] is None and ids == ["visit-hk_takatsukishi", "visit-jr_ibaraki"], "fixed catalogue")
            require(digest([{"id":i,"kind":"visit-any","stationIds":[i[6:]]} for i in ids]) == r["catalogueHash"], "fixed catalogue hash")
        for x in [c["control"], *c["rows"]]:
            out = x["publicOutput"]
            require(out["slot"] == q["slot"] and out["at"] == q["at"], "public time")
            if out["proposal"] is not None:
                require(out["proposal"]["templateId"] in ids and out["proposal"]["deadline"] == q["deadline"], "proposal")
        for x in c["rows"]:
            k = x["case"]
            if k in CASES[:3]:
                selected = ids if k == "all" else ids[:1] if k == "first" else []
                response = {"status":"ok","text":compact({"candidateIds":selected})}
                status = "accepted"
            elif k == "invalid":
                response, status = {"status":"ok","text":"invalid"}, k
            else:
                response, status = {"status":k,"text":None}, k
            require(x["response"] == response and x["replayStatus"] == status, "response")
            require(x["nextSeed"] == c["control"]["nextSeed"], "seed advance")
            if k in ("all","invalid","unavailable","cost-limit"):
                require(all(x[f] == c["control"][f] for f in FIELDS), "control equality")
                equality += 1
            if k == "empty":
                require(x["publicOutput"]["proposal"] is None, "empty proposal")
                empty += 1
            if k == "first" and x["publicOutput"]["proposal"] is not None:
                require(x["publicOutput"]["proposal"]["templateId"] == ids[0], "first candidate")
    proposed = lambda x: x["publicOutput"]["proposal"] is not None
    rebuilt = []
    for cat in CATALOGUES:
        for t in p["teams"]:
            g = [r for r in records if r["catalogue"] == cat and r["teamCount"] == t]
            for k in CASES:
                rebuilt.append({"catalogue":cat,"teamCount":t,"case":k,"expected":len(g),"compared":len(g),
                    "proposed":sum(proposed(next(x for x in r["comparison"]["rows"] if x["case"] == k)) for r in g),
                    "controlProposed":sum(proposed(r["comparison"]["control"]) for r in g),"notCompared":0})
    require(rebuilt == d["summary"], "producer summary mismatch")
    by_catalogue = {}
    for cat in CATALOGUES:
        g = [r for r in records if r["catalogue"] == cat]
        controls = [r["comparison"]["control"] for r in g]
        first = [r["comparison"]["rows"][1] for r in g]
        by_catalogue[cat] = {"conditions":len(g),"controlProposed":sum(map(proposed,controls)),
            "firstProposed":sum(map(proposed,first)),
            "changedPublicOutput":sum(a["publicOutput"] != b["publicOutput"] for a,b in zip(controls,first)),
            "offsetControlProposed":{str(o):sum(proposed(r["comparison"]["control"]) for r in g if r["offset"] == o) for o in p["offsets"]},
            "sums":{k:[sum(x[k] for x in controls),sum(x[k] for x in first)] for k in ("totalNodes","metricNodes","verifiedCount","elapsedMs")},
            "medianElapsedMs":[median(x["elapsedMs"] for x in controls),median(x["elapsedMs"] for x in first)]}
    return {"inputBytes":len(raw),"inputSha256":sha256(raw).hexdigest(),"planHash":d["planHash"],
            "matches":4,"conditions":len(records),"responses":len(records)*len(CASES),
            "controlEqual":equality,"emptyNull":empty,"byCatalogue":by_catalogue,
            "responseStatuses":dict(Counter(x["internalStatus"] for r in records for x in r["comparison"]["rows"])),
            "scope":"stored-record consistency only; no engine rerun or execution HEAD verification"}

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--sha256", required=True)
    args = parser.parse_args()
    raw = args.file.read_bytes()
    require(sha256(raw).hexdigest() == args.sha256, "input SHA256 mismatch")
    print(json.dumps(audit(raw), ensure_ascii=False, indent=2))
