# 分類補完取得の事前検査

#412 F4、#517/#522。候補JSONの記録SHA、固定順位・境界・属性から選択を再検証し、既存pilotと同じ50件単位の要求集合を出力する。最大200件、固定集合のみ。出力は取得用マニフェストではなくfetchAuthorized=false。ネットワーク実行・承認記録・再開の実装は後続。実データ未実行。

```bash
python3 -B experiments/phase5-geodata/frontier-fetch-preflight.py \
  "$CANDIDATE" "$PRIORITY" "$GRAPH" "$ATTR" "$EXTRA" "$PREFLIGHT" \
  --candidate-sha "$RECORDED_SHA256"
```

各パスは絶対パス、候補は#517で生成したもの。SHAは別途記録した値を使う。出力は新規ファイル。正式規則変更なし。
