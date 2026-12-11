# Wikidata分類グラフの有界探索診断

#412 F4。#493の追加属性実測記録を先に統合する。初回・追加属性JSONLの固定SHA・報告を照合し、取得済みのP31/P279の直接項目記述から有向辺を作る。normal/preferredを候補として残し、deprecatedは除外する。修飾子の存在は保持するが適用条件は判断しない。P180/P547は分類辺にしない。

正常応答のP279部分グラフの強連結成分から循環を診断する。初回のOSMタグ付きQIDを起点に、P31を1回、その後P279のみ最大8段、1起点最大10000固有参照先まで幅優先探索する。未取得・例外の参照先はそこで停止し、到達起点数と最小深さを記録。深さと件数上限への到達を別々に報告する。起点はPOIに限定されず、名寄せ・意味・安全性は未確認。到達数は取得候補の優先度を検討する材料であり、追加取得の自動承認ではない。

## 実行（#493と本PRの独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
ATTR="$HOME/keihan-tag-geodata/wikidata-attributes-20261211T104717Z"
EXTRA="$HOME/keihan-tag-geodata/wikidata-target-attributes-20261211T135532Z"
GRAPH="$HOME/keihan-tag-geodata/wikidata-hierarchy-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/wikidata-hierarchy.py "$ATTR" "$EXTRA" "$GRAPH"
```

通信・追加パッケージ不要、1GiB以上の空き。分類辺、起点集計、未解決境界を別JSONLに保存し、報告にSHAと行数を記録する。循環、自己参照、深さ上限、件数上限、非推奨除外、P31/P279の区別を合成試験する。実データ未計測、正式規則・固定59駅を変更しない。
