# POI起点の未取得分類の優先順位比較

#412 F4。#504先行統合。既存の初回・追加属性、分類報告と境界JSONL、改善済み対応候補DBを固定SHAで照合する。分類探索を再実行し、634件の境界の全起点数・最小深さが一致することを確認。qid_groupのpoi_count>0をPOIタグ付き起点とし、固有QID単位で数える。境界外や未確認地物も含み、物理地点数やミッション適格数ではない。全起点順とPOI起点数優先順について50/100/200/400/634件の候補選択を比較する。現在の境界を一部または全て含むPOI起点数と起点・境界の組数を評価。取得後の新たな上位分類や意味的有用性は予測しない。追加通信・自動取得承認なし。

## 実行（#504と本PRの統合後）

```bash
git switch main
git pull --ff-only
git status --short
ATTR="$HOME/keihan-tag-geodata/wikidata-attributes-20261211T104717Z"
EXTRA="$HOME/keihan-tag-geodata/wikidata-target-attributes-20261211T135532Z"
GRAPH=$(find "$HOME/keihan-tag-geodata" -maxdepth 2 -name hierarchy-report.json -type f -exec sha256sum {} + | awk '$1=="a8893c830cf3ff861d159665c9a44d61d5eae6c41a4f5fa118c1139ccf495e04" {sub(/\/hierarchy-report.json$/,"",$2);print $2;exit}')
LINKS=$(find "$HOME/keihan-tag-geodata" -maxdepth 2 -name poi-identity-links.sqlite -type f -exec sha256sum {} + | awk '$1=="0a01a4ed943cff132fc998c120b60b643766491c2ced2d285559a52d2dfcc99d" {sub(/\/poi-identity-links.sqlite$/,"",$2);print $2;exit}')
OUT="$HOME/keihan-tag-geodata/poi-frontier-priority-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/poi-frontier-priority.py "$ATTR" "$EXTRA" "${GRAPH:?fixed graph not found}" "${LINKS:?fixed links not found}" "$OUT"
```

追加パッケージ不要、空き1GiB以上。合成試験で全起点順とPOI起点順が異なる例と固定境界不一致を検査する。実測未実施、正式規則変更なし。
