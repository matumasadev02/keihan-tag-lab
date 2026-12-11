"""Verify fixed frontier evidence and emit an offline candidate plan, never a fetch manifest."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

QID = re.compile(r"Q[1-9][0-9]*")
BUDGETS = (50, 100, 200)
BASE_KEYS = {"qid", "status", "rootCount", "minP279Depth", "missionEligible"}
RANK_KEYS = BASE_KEYS | {"poiRootCount", "poiMinP279Depth"}


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def checked(path, expected, size=None):
    if not path.is_file() or path.is_symlink():
        raise ValueError("regular input required")
    raw = path.read_bytes()
    if digest(raw) != expected or (size is not None and len(raw) != size):
        raise ValueError("fixed input mismatch: " + path.name)
    return raw


def rows(raw):
    return [json.loads(line) for line in raw.decode("utf-8").splitlines()]


def valid_qid(q):
    return isinstance(q, str) and QID.fullmatch(q) is not None


def integer(n, lower, upper):
    return type(n) is int and lower <= n <= upper


def select(ranked, frontier, requested, budget):
    if type(budget) is not int or budget not in BUDGETS:
        raise ValueError("unsupported budget")
    original = {}
    for r in frontier:
        q = r.get("qid")
        if (set(r) != BASE_KEYS or not valid_qid(q) or q in original
                or r["status"] != "not-requested" or r["missionEligible"] is not False
                or not integer(r["rootCount"], 1, 5426)
                or not integer(r["minP279Depth"], 0, 8)
                or q in requested):
            raise ValueError("invalid frontier identity or state")
        original[q] = r
    seen = set()
    for r in ranked:
        q = r.get("qid")
        if (set(r) != RANK_KEYS or not valid_qid(q) or q in seen or q not in original
                or {k: r[k] for k in BASE_KEYS} != original[q]
                or type(r["rootCount"]) is not int or type(r["minP279Depth"]) is not int
                or r["missionEligible"] is not False
                or not integer(r["poiRootCount"], 0, r["rootCount"])):
            raise ValueError("ranked frontier mismatch")
        n, d = r["poiRootCount"], r["poiMinP279Depth"]
        if (n == 0 and d is not None) or (n > 0 and not integer(d, r["minP279Depth"], 8)):
            raise ValueError("invalid POI depth")
        seen.add(q)
    if seen != set(original):
        raise ValueError("incomplete frontier")
    order = lambda r: (-r["poiRootCount"], r["poiMinP279Depth"] if r["poiMinP279Depth"] is not None else 999,
                       -r["rootCount"], r["minP279Depth"], r["qid"])
    if ranked != sorted(ranked, key=order):
        raise ValueError("noncanonical ranking")
    selected = [r for r in ranked if r["poiRootCount"] > 0][:budget]
    if len(selected) != budget:
        raise ValueError("insufficient POI-linked candidates")
    return selected


def requested_ids(initial, additional):
    result = set()
    for r in initial + additional:
        q = r.get("qid")
        if not valid_qid(q) or q in result or r.get("missionEligible") is not False:
            raise ValueError("invalid requested identity")
        result.add(q)
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("priority", type=Path, help="fixed priority output directory")
    p.add_argument("hierarchy", type=Path, help="fixed hierarchy output directory")
    p.add_argument("initial", type=Path, help="fixed initial attributes directory")
    p.add_argument("additional", type=Path, help="fixed additional attributes directory")
    p.add_argument("output", type=Path, help="new candidate JSON outside input directories")
    p.add_argument("--budget", type=int, choices=BUDGETS, default=200)
    a = p.parse_args()
    repo = Path(__file__).resolve().parents[2]
    if not all(x.is_absolute() for x in (a.priority,a.hierarchy,a.initial,a.additional,a.output)):
        raise ValueError("absolute paths required")
    dirs = [repo] + [x.resolve(strict=True) for x in (a.priority,a.hierarchy,a.initial,a.additional)]
    out = a.output.parent.resolve(strict=True) / a.output.name
    for i, x in enumerate(dirs):
        for y in dirs[i+1:] + [out]:
            if x == y or x in y.parents or y in x.parents:
                raise ValueError("input/output paths overlap")
    if out.exists() or out.is_symlink():
        raise ValueError("new output required")
    def git(*args):
        return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()
    if git("status", "--porcelain"):
        raise ValueError("clean checkout required")
    head = git("rev-parse", "HEAD")
    base = Path(__file__).resolve().parent
    pe = json.loads((base/"poi-frontier-priority-evidence-2026-12-12.json").read_text(encoding="utf-8"))
    he = json.loads((base/"hierarchy-evidence-2026-12-11.json").read_text(encoding="utf-8"))
    git("merge-base", "--is-ancestor", pe["head"], head)
    if pe["hierarchyReportSha256"] != he["reportSha256"]:
        raise ValueError("evidence chain mismatch")
    if pe["status"] != "diagnostics-only" or pe["missionEligible"] is not False:
        raise ValueError("invalid evidence scope")
    pr, hi, ini, extra = dirs[1:]
    report_raw = checked(pr/"priority-report.json", pe["reportSha256"], pe["reportBytes"])
    report = json.loads(report_raw)
    if any(report.get(k) != v for k,v in pe.items() if k not in ("reportSha256","reportBytes","evidenceBasis")):
        raise ValueError("report evidence mismatch")
    rank_raw = checked(pr/"poi-frontier-priority.jsonl", pe["outputSha256"], pe["outputBytes"])
    checked(hi/"hierarchy-report.json", he["reportSha256"], he["reportBytes"])
    f = he["files"]["frontier.jsonl"]
    frontier_raw = checked(hi/"frontier.jsonl", f["sha256"], f["bytes"])
    initial = rows(checked(ini/"attribute-candidates.jsonl", he["initialAttributeSha256"]))
    additional = rows(checked(extra/"target-attribute-candidates.jsonl", he["additionalAttributeSha256"]))
    ranked, frontier = rows(rank_raw), rows(frontier_raw)
    if (len(ranked) != pe["distinctFrontierQids"] or len(frontier) != f["rows"]
            or len(initial) != pe["initialRoots"]
            or sum(r["poiRootCount"] > 0 for r in ranked) != pe["poiReachableFrontierQids"]
            or sum(r["poiRootCount"] for r in ranked) != pe["poiRootFrontierPairs"]):
        raise ValueError("fixed totals mismatch")
    selected = select(ranked, frontier, requested_ids(initial, additional), a.budget)
    expected = next(r for r in pe["budgetComparisons"]["poiRoots"] if r["budget"] == a.budget)
    if sum(r["poiRootCount"] for r in selected) != expected["poiRootFrontierPairsSelected"]:
        raise ValueError("selected pair count mismatch")
    plan = dict(schema="phase5-poi-frontier-candidate-plan-v1", head=head,
                priorityReportSha256=pe["reportSha256"], priorityOutputSha256=pe["outputSha256"],
                frontierSha256=f["sha256"], initialAttributeSha256=he["initialAttributeSha256"],
                additionalAttributeSha256=he["additionalAttributeSha256"],
                budget=a.budget, candidates=selected, pairCount=expected["poiRootFrontierPairsSelected"],
                purpose="bounded P31/P279 classification hints; not semantic validity",
                status="offline-candidates-only", fetchAuthorized=False, missionEligible=False,
                sourceLicense=pe["license"], attributeSourceLicense=pe["attributeSourceLicense"],
                attribution=pe["attribution"],
                limitations=["separate owner authorization and fetch design review required",
                             "at most one additional round; no recursive fetch",
                             "not a fetch manifest; no network or mission eligibility"])
    with out.open("x", encoding="utf-8") as stream:
        json.dump(plan, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps(dict(status=plan["status"], selected=len(selected), pairCount=plan["pairCount"],
                          planSha256=digest(out.read_bytes()), fetchAuthorized=False, missionEligible=False)))


if __name__ == "__main__":
    main()
