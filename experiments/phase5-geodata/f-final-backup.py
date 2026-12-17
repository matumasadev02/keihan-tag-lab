"""Freeze and verify both Phase 5 F trees, without performing any external transfer."""
import argparse
import importlib.util
import json
import re
from pathlib import Path

BASE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("backup",BASE/"geodata-backup-inventory.py")
backup=importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)
stage=backup.stage
SCHEMA="phase5-f-final-backup-v1"
# These artifacts were produced after the original geodata inventory design.
# Search both trees by basename and exact digest; preserve all matching paths.
REQUIRED=[
 ("regional.osm.pbf","641d01e4d96e498cc4069872462e2e72b2db22e0379b107860777bd50d636f49","#417","compare-local.mjs"),
 ("all-multipolygon.osm.pbf","bd4b095843a5359c92851e77c741e274554a25bbdac70d3d3835245be12fcc89","#417","compare-local.mjs"),
 ("tag-only.osm.pbf","a56b9f09ba09d44df93afc70d245b40534b39dc31a4b7671ccf337997cf4d259","#417","compare-local.mjs"),
 ("A.sqlite","bae619e8dcfcb0b70047e2516e37c2d1d8a481602da5011f197f611a88421ce7","#412","foot-road-variants.py"),
 ("B1.sqlite","9f8e5e70e9cbf949e0f7814386880b7c1c6c364d650729c1d9ed8b67705ccebc","#412","foot-road-variants.py"),
 ("B2.sqlite","b145b220085da9d537234b223834b13b6b0c4ba31c7d3757cdee36b57eb9f3d8","#412","foot-road-variants.py"),
 ("B3.sqlite","893ac68b5f1325d6add4b66a2293091f24b2f7fbeab61b233f5eda77d85d761d","#412","foot-road-variants.py"),
 ("B2E.sqlite","22736b75a2ee819c914fcbf843c64d655eeab3429fb8d5b3b23c459c2774524b","#528","foot-entrance-variants.py"),
 ("entrance-contact-hints.jsonl","1ab76c7a18f3eb2fa781de5b1a9c1def42a31e97a0c8af7b92c8045337db895c","#412","entrance-way-contacts.py"),
 ("entrance-contact-report.json","a76793b09ab7049e24dcc185c47c8334e1e8a88feb93e039182316dda0399e0c","#412","entrance-way-contacts.py"),
 ("B3E.sqlite","d0fc37986b85b5e532a0112665249f530d6bc3596366f6c3605f97cd48bc31bf","#528","foot-entrance-variants.py"),
 ("station-ledger.json","fd7b8f5bcae71eab1e13462e968cf8b589344011b77295cd4f09271697d50fe3","#528","geodata-local-validation.py"),
 ("frontier-candidates.json","ea8fcbb2e859e3e2c39563af1e8885488cd8a4bc34146cbf65883c9db44a4827","#528","geodata-local-validation.py"),
 ("frontier-preflight.json","d160a054c2cd1ffd2e75eceb1f3ff70f385b330cf6baca1b5d7820f9d3d85293","#528","geodata-local-validation.py"),
 ("station-relation-audit.json","1dd82e9fbdd27355839cfbb4d02d25c1774828e7e1773e71b2a9045e864a959e","#536","station-relation-audit.py"),
 ("station-operator-evidence.json","bfde1940770e63d2bc300a08925979ab06189ab1862505df5de7a4016dc161d1","#412","station-operator-evidence.py"),
 ("area-overlay.json","8cf4ae67e449d5db3d676c4d7be3459b42a69e4a81293268133590326e1b23ab","#543/#544","bounded-area-overlay.py"),
 ("direct-target-probes.json","dccd2f7efa802d525daea93f163599dc9177d4b76bdacd0d196bdac9179db354","#535","direct-target-positive-probes.py"),
 ("observation-point-probes.json","e6412cb880034c8de43413a5a5c22b376b1502f5cb2afa6459bfb63d4b7b307c","#558","observation-point-probes.py"),
 ("b3e-route-benchmark.json","c254711d347b17231fd181f3a7e6587b30d16e79aa983571aab4369bb021a422","#558","b3e-route-benchmark.py"),
 ("observation-time-handoff.json","9598fe6c8b457fab75a6999f4d371f110d09631b5e02c8c0e8563e8a06664ae4","#564","observation-time-handoff.mjs"),
 ("overlay-b3e-loaded-benchmark.json","48104ffa81f04b1d6b58856dcd2f4fb2c2ed7ac225d16868c03d2685a7e97add","#564","overlay-b3e-loaded-benchmark.py"),
 ("semantic-cache-baseline.json","b71595df99dd303e24398faac8b137002b4f25299169cb0c38265cf0df7ceaea","#569","semantic-cache-benchmark.py"),
 ("semantic-cache-cached.json","be1e719073669441e5c198a2d3e0f7fef9b37744e1ca08f15b5819b1383a0faa","#569","semantic-cache-benchmark.py"),
 ("f8-common-catalogue.json","601678075581b6b774fc9a3b583e3dac495eabe1018d7f6bd56a91572562b2bf","#570","f8-common-catalogue.mjs"),
 ("f8-minimum-set.json","ed92cf05f69374571ca6efeaa9fd9fbb290b2c6f557eb316a9754b942a2a2f5f","#575","f8-minimum-set.mjs"),
 ("common-search.json","cb516d2ee99a94998ecc930722acd8c3f2bd7faafd09c07f3282ded00db8b31a","#575","common-search.py"),
 ("rebuild-summary.json","9d4b7ab48f32eb6c93c46577f0c0882cb5e26c468947af699933648bd12a16f0","#596","f-fixed-input-rebuild.py"),
 ("search-exit-coverage.json","65dabefd9ecdb28a22e65d6574445dce34cced73c95b21bc40a203c0c41583f1","#596","common-search.py --coverage-suite"),
 ("uji-bounded-observations.json","537704340a5af6f061ab124220025c56e4d19b822a7c135ef1d264433c6b38b3","#596","f-uji-bounded-observations.py"),
 ("f8-public-history-replay.json","e8443b2e51eb1ff32e279db5658520e24c40709f988a81ced95f315c0401e186","#600","f8-public-history-replay.mjs"),
 ("f8-nonempty-controls.json","cc7eb842db899af086a2f9fba9c4926594a7019403da0b24abd8987656cb1823","#611","f8-nonempty-controls.mjs"),
 # Preserve the upstream reports required by the existing fixed-input builders
 # and the diagnostic evidence behind F3/F4, not just the final DBs.
 ("report.json","abc6e8fd17c997af8bf2b6eb39924feab7b94e706e53fc3db038840fa5b38c37","staging-evidence-2026-12-11.json","compare-local.mjs"),
 ("area-report.json","f141a97666fb8d76b06d5feec90c6d66d60c9419b269c2d6d8a9a6dd4331fb09","position-evidence-2026-12-11.json","poi-area-db.py"),
 ("identity-link-report.json","d4fb67de51b91f2edea8d9a21de06286508f985966053be7c8fe433d30f95a12","position-evidence-2026-12-11.json","poi-identity-links.py"),
 ("attribute-report.json","0a4de31580156d1a3afa67be9a1b61234fd4485fe09c9f23fae445d5fca317ac","target-plan-evidence-2026-12-11.json","wikidata-attributes.py"),
 ("target-attribute-report.json","a871eb6a38434ab60d20ce6637a54493026bf0bbbec39f8baba4eb1fb09740b4","hierarchy-evidence-2026-12-11.json","wikidata-target-attributes.py"),
 ("target-plan-report.json","1911ff49b14a3587cfdd73eb761ce53e42e518f828fad57e0519d87955e200eb","target-fetch-evidence-2026-12-11.json","wikidata-target-plan.py"),
 ("position-report.json","5b1515fc2b62209a2d3b03c5a2e4d230a0c9212a0fe6b481842d26f9c9af8d5a","position-evidence-2026-12-11.json","poi-position-audit.py"),
 ("unavailable-position-hints.jsonl","c0d511640becacc7e4d37c87ddd56339becfa5bee1db6cff327aacb8e823f043","position-unavailable-evidence-2026-12-11.json","poi-position-unavailable.py"),
 ("unavailable-report.json","6379cb3fa9125e5689af540b15270562cb37b763b2d6d10cbd1ab3309945343c","position-unavailable-evidence-2026-12-11.json","poi-position-unavailable.py"),
 ("way-audit.json","c7ec79e14db043deee3d186fac2d6cfb7eeae8afc24488f12a697274d13184a1","bounded-area-overlay.py AUDIT_SHA","unclassified-way-audit.py"),
 ("priority-report.json","1651d475cb20e598b42e808aa1be73335cb60797ce2c80b1b08f07f82a285957","poi-frontier-priority-evidence-2026-12-12.json","poi-frontier-priority.py"),
 ("poi-frontier-priority.jsonl","bc1ae90ca8c153a151a0c4bd25df59c34d62919ca609c5e49721eb4a4189e073","poi-frontier-priority-evidence-2026-12-12.json","poi-frontier-priority.py"),
]

def artifact_name(path,name):
    base=Path(path).name
    return base==name or (name.endswith(".json") and re.fullmatch(re.escape(name[:-5])+r"-[0-9]{8}T[0-9]{6}Z\.json",base) is not None)

def require_artifacts(roots,trees,required=REQUIRED):
    found=[]
    for name,digest,source,regeneration in required:
        matches=[dict(tree=k,**row) for k,rows in trees.items() for row in rows
                 if artifact_name(row["path"],name) and row["sha256"]==digest]
        if not matches:
            raise ValueError("missing required artifact: "+name+" "+digest)
        heads=set()
        if name.endswith(".json"):
            for row in matches:
                obj=json.loads((roots[row["tree"]]/row["path"]).read_text(encoding="utf-8"))
                if isinstance(obj,dict) and isinstance(obj.get("head"),str):
                    heads.add(obj["head"])
        found.append(dict(name=name,sha256=digest,source=source,regeneration=regeneration,
                          executionHeads=sorted(heads),matches=matches))
    return found

def capture(roots):
    trees={k:backup.inventory(v) for k,v in roots.items()}
    fixed=backup.fixed_inputs(roots["geodata"],trees["geodata"])
    required=require_artifacts(roots,trees)
    for key,root in roots.items():
        backup.verify(trees[key],backup.inventory(root))
    return dict(trees=trees,core=fixed,requiredArtifacts=required)

def compare(expected,actual):
    if any(expected.get(k)!=actual[k] for k in ("trees","core","requiredArtifacts")):
        raise ValueError("restored trees or required evidence differ")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode",choices=("create","verify"))
    p.add_argument("geodata",type=Path)
    p.add_argument("validation",type=Path)
    p.add_argument("manifest",type=Path)
    p.add_argument("--expected-manifest-sha256")
    a=p.parse_args()
    for v in (a.geodata,a.validation):
        if not v.is_absolute() or v.resolve(strict=True)!=v or not v.is_dir():
            raise ValueError("absolute nonsymlink directory required")
    if not a.manifest.is_absolute() or a.manifest.parent.resolve(strict=True)!=a.manifest.parent or a.manifest.is_symlink():
        raise ValueError("absolute nonsymlink manifest required")
    roots=dict(geodata=a.geodata,validation=a.validation)
    repo=BASE.parents[1]
    stage.separate(a.geodata,a.validation)
    for root in roots.values():
        stage.separate(root,repo)
        stage.separate(root,a.manifest)
    stage.separate(repo,a.manifest)
    if stage.run_git(repo,"status","--porcelain"):
        raise ValueError("clean checkout required")
    head=stage.run_git(repo,"rev-parse","HEAD")
    if a.mode=="verify":
        if not a.expected_manifest_sha256 or stage.file_hash(a.manifest)!=a.expected_manifest_sha256:
            raise ValueError("trusted manifest digest required")
        expected=json.loads(a.manifest.read_text(encoding="utf-8"))
        if expected["schema"]!=SCHEMA or expected["missionEligible"] is not False:
            raise ValueError("manifest scope")
        stage.run_git(repo,"merge-base","--is-ancestor",expected["head"],head)
    elif a.expected_manifest_sha256 or a.manifest.exists():
        raise ValueError("new manifest required")
    data=capture(roots)
    if stage.run_git(repo,"status","--porcelain") or stage.run_git(repo,"rev-parse","HEAD")!=head:
        raise ValueError("checkout changed")
    if a.mode=="create":
        with a.manifest.open("x",encoding="utf-8") as f:
            json.dump(dict(schema=SCHEMA,head=head,missionEligible=False,**data),f,indent=2,ensure_ascii=False)
            f.write("\n")
    else:
        compare(expected,data)
        if stage.file_hash(a.manifest)!=a.expected_manifest_sha256:
            raise ValueError("manifest changed")
    print(json.dumps(dict(schema=SCHEMA,head=head,mode=a.mode,manifestSha256=stage.file_hash(a.manifest),
        status="inventory-created" if a.mode=="create" else "restored-files-identical",
        trees={k:dict(files=len(v),bytes=sum(r["bytes"] for r in v)) for k,v in data["trees"].items()},
        core=data["core"],requiredArtifacts=len(data["requiredArtifacts"]),missionEligible=False,
        limitations=["all writers must be stopped; no upload or download is performed",
                     "restore verifies bytes, not the external transport; owner must record the actual download",
                     "fixed core provenance in prior evidence; no independent validation of additional files"]),indent=2))
if __name__=="__main__":
    main()
