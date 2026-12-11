# Wikidata直接属性の抽出

#412 F4、#454の固定実測記録に依存する。全109バッチと検索DBを再照合し、最終報告・manifestのSHA・各受領記録と生応答SHA・分類・版を確認する。同じ出力先への通信処理と同時実行しない。全5426要求を1件1行のJSONLに保存し、不一致・欠落も独立した行として残す。正常応答のみ日本語・英語ラベル、説明、別名、P31（分類）、P279（上位分類）、P180（描写対象）、P547（記念する対象）の直接記述を抽出する。取得時刻・版・生応答SHA・記述ID・順位・値の種別・修飾子の有無・参照数を保持する。非推奨順位も削除しない。属性の値が不明・なし・未対応の場合は対象QIDを作らない。属性がないことを否定の証明に使わない。

直接属性の対象QIDについて同じ取得一覧で正常応答があるかを区別する。追加QID取得、上位分類の推移的探索、ID置換、名称類似による同一視は行わない。元応答の全修飾子・参照は生JSONに残る。属性の妥当性・時間条件・事実確認・OSMとの対応は未検証。CC0構造化属性とODbL中間DBは別保存。外部通信や画像取得は行わない。発令可否は全件false。

## 実行（#454と本PRのレビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
CATALOGUE="$HOME/keihan-tag-geodata/wikidata-catalogue-20261211"
ATTR="$HOME/keihan-tag-geodata/wikidata-attributes-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/wikidata-attributes.py "$SEARCH" "$CATALOGUE" "$ATTR"
cat "$ATTR/attribute-report.json"
```

追加パッケージ・通信不要、最低1GiB空き容量。検索ディレクトリは前回と同じ固定入力。最終報告はcatalogue-report-li8leo99.json。出力は属性候補JSONLと集計報告で、実測は未実施。合成試験では値種別、順位、不一致・欠落の隔離、追加対象の有無、元応答の改変検知を確認する。正式規則と固定59駅は変更しない。
