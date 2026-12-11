"""First research-only semantic query slice; no route or mission decision."""
import argparse
from collections import Counter
import hashlib
import importlib.util
import json
from pathlib import Path
import re
from contextlib import ExitStack

spec = importlib.util.spec_from_file_location("inspect_geo", Path(__file__).with_name("geodata-inspect.py"))
geo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)
QID = re.compile(r"Q[1-9][0-9]*")
FILTERS = {"tag", "name", "classQid", "depictsQid", "commemoratesQid"}
TYPES = {"n": "node", "w": "way", "r": "relation"}
UNKNOWN = "unknown-or-incomplete"
NO = "no-known-match"
MATCH = "matched-hint"


def validate(query):
    if not isinstance(query, dict) or set(query) != {"queryId", "snapshotId", "scope", "limit", "filters"}:
        raise ValueError("invalid query keys")
    for key in ("queryId", "snapshotId"):
        if not isinstance(query[key], str) or not query[key] or len(query[key]) > 128:
            raise ValueError("invalid query identity")
    if query["scope"] != "all":
        raise ValueError("only all-area semantic scope implemented")
    if type(query["limit"]) is not int or not 1 <= query["limit"] <= 500:
        raise ValueError("invalid limit")
    f = query["filters"]
    if not isinstance(f, dict) or not f or set(f) - FILTERS:
        raise ValueError("unsupported or empty filters")
    for key, value in f.items():
        if key == "tag":
            if not isinstance(value, dict) or set(value) != {"key", "value"} or any(
                    not isinstance(v, str) or not v or len(v) > 256 for v in value.values()):
                raise ValueError("invalid tag")
        elif not isinstance(value, str) or not value.strip() or len(value) > 256:
            raise ValueError("invalid filter")
        elif key.endswith("Qid") and not QID.fullmatch(value):
            raise ValueError("invalid QID")
    return f


def claim_evidence(c, states):
    q = c["targetQid"]
    return dict(property=c["property"], targetQid=q, rank=c["rank"],
                hasQualifiers=c["hasQualifiers"], responseStatus=states.get(q, "not-requested"),
                statementId=c.get("statementId"))


def evaluate(tags, attrs, states, adj, filters):
    q = tags.get("wikidata")
    row = attrs.get(q, {})
    present = states.get(q) == geo.PRESENT
    evidence, results = [], {}
    incomplete = False
    for key, value in filters.items():
        hits = []
        unknown = False
        if key == "tag":
            if tags.get(value["key"]) == value["value"]:
                hits.append(dict(source="OSM", tag=value))
        elif key == "name":
            needle = value.casefold()
            for k, v in sorted(tags.items()):
                if (k == "name" or k.startswith("name:") or k in ("alt_name", "official_name")) and needle in v.casefold():
                    hits.append(dict(source="OSM", tagKey=k, value=v))
            if present:
                for name in sorted(set(geo.names(row))):
                    if needle in name.casefold():
                        hits.append(dict(source="Wikidata", qid=q, value=name))
            unknown = not present
        elif key == "classQid":
            if present:
                reached, pending, cut, exhausted = geo.hierarchy.reach(q, adj, states)
                unknown = bool(pending or cut or exhausted)
                incomplete |= unknown
                if value in reached:
                    hits.append(dict(source="Wikidata", property="P31/P279", targetQid=value,
                                     p279Depth=reached[value], responseStatus=states.get(value, "not-requested"),
                                     qualifiedClaimsUnverified=True))
            else:
                unknown = True
        else:
            prop = {"depictsQid": "P180", "commemoratesQid": "P547"}[key]
            if present:
                hits = [claim_evidence(c, states) for c in geo.claims(row, prop) if c["targetQid"] == value]
                unknown = any(c.get("status") != "direct-item-unverified" for c in row.get("properties", {}).get(prop, [])
                              if c.get("rank") in ("normal", "preferred"))
            else:
                unknown = True
        results[key] = MATCH if hits else UNKNOWN if unknown else NO
        evidence.extend(dict(filter=key, **h) for h in hits)
    status = NO if NO in results.values() else UNKNOWN if UNKNOWN in results.values() else MATCH
    return status, results, evidence, incomplete


def search(candidates, attrs, states, adj, query, *, sort_key=None):
    filters = validate(query)
    counts = Counter()
    output = []
    seen = set()
    incomplete = 0
    for kind, oid, tags, geometry in candidates:
        if kind not in TYPES or type(oid) is not int or oid <= 0 or (kind, oid) in seen:
            raise ValueError("invalid or duplicate typed identity")
        seen.add((kind, oid))
        status, filters_result, evidence, partial = evaluate(tags, attrs, states, adj, filters)
        counts[status] += 1
        incomplete += partial
        if status != MATCH:
            continue
        q = tags.get("wikidata")
        output.append(dict(osmType=TYPES[kind], osmId=oid, name=tags.get("name:ja") or tags.get("name")
                           or (geo.label(q, attrs) if q else None), wikidataQid=q,
                           wikidataStatus=states.get(q, "not-requested" if q else "not-linked"),
                           geometry=geometry, attributeStatus=status, filterStatus=filters_result,
                           matchedBy=evidence, classificationIncomplete=partial,
                           routeStatus="not-requested", distanceM=None,
                           sourceLicense="ODbL-1.0", attributeSourceLicense="CC0-1.0",
                           attribution=geo.ATTRIBUTION, missionEligible=False))
    output.sort(key=sort_key or (lambda x: (x["osmType"], x["osmId"])))
    matched = len(output)
    return dict(query=query, scanned=len(seen), totalMatches=matched, returned=min(matched, query["limit"]),
                resultTruncated=matched > query["limit"], classificationIncompleteCount=incomplete,
                statusCounts={k: counts[k] for k in (MATCH, NO, UNKNOWN)},
                results=output[:query["limit"]], status="research-only", missionEligible=False,
                limitations=["semantic hints only; absence of a known match is not a verified negative",
                             "bbox-contained areas only; no spatial or route filter in this slice",
                             "no automatic identity merge, network, or mission eligibility"])


def snapshot():
    return {name: geo.evidence(key)[field] for name, key, field in (
        ("points", "node-search", "sqliteSha256"), ("areas", "area", "sqliteSha256"),
        ("initialAttributes", "attribute", "outputSha256"),
        ("additionalAttributes", "target-attribute", "outputSha256"))}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=geo.ROOT)
    p.add_argument("--snapshot", action="store_true")
    p.add_argument("--query", type=Path)
    a = p.parse_args()
    if a.snapshot == bool(a.query):
        p.error("choose exactly one of --snapshot or --query")
    fixed = snapshot()
    sid = hashlib.sha256(json.dumps(fixed, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    if a.snapshot:
        print(json.dumps(dict(snapshotId=sid, inputSha256=fixed), indent=2))
        return
    q = json.loads(a.query.read_text(encoding="utf-8"))
    validate(q)
    if q["snapshotId"] != sid:
        raise ValueError("snapshot mismatch")
    root = a.root.resolve(strict=True)
    head = geo.stage.run_git(geo.REPO, "rev-parse", "HEAD")
    if geo.stage.run_git(geo.REPO, "status", "--porcelain"):
        raise ValueError("clean checkout required")
    attrs, states, adj = geo.attributes(root)
    with ExitStack() as stack:
        points = stack.enter_context(geo.read_db(geo.locate(root, "node-search.sqlite", fixed["points"]), fixed["points"]))
        areas = stack.enter_context(geo.read_db(geo.locate(root, "poi-area.sqlite", fixed["areas"]), fixed["areas"]))
        result = search(geo.all_candidates(points, areas), attrs, states, adj, q)
    # Recheck attributes and checkout before emitting results.
    for name, key in (("attribute-candidates.jsonl", "initialAttributes"),
                      ("target-attribute-candidates.jsonl", "additionalAttributes")):
        geo.locate(root, name, fixed[key])
    if geo.stage.run_git(geo.REPO, "rev-parse", "HEAD") != head or geo.stage.run_git(geo.REPO, "status", "--porcelain"):
        raise ValueError("checkout changed")
    print(json.dumps(dict(schema="phase5-geodata-semantic-query-v1", head=head, snapshotId=sid,
                          inputSha256=fixed, **result), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
