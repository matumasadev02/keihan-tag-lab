# 位置不明の対応候補の理由診断

#412 F3。#498実測記録の先行統合が必要。位置診断で不明だった152組の両端を型付きIDで中間DBと面分類表に照合し、node境界外・座標不明・面未分類・意味未対応・形状未対応・外接矩形の境界状態等を区別する。既存面分類の3項目を保持し、両端の延べ件数と固有型付きID数、片端/両端不明を集計する。新しい形状を作らず、名寄せや通行の確定をしない。

## 実行（#498と本PRの独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
AREA="$HOME/keihan-tag-geodata/area-20261211T105429Z"
EXPECTED="5b1515fc2b62209a2d3b03c5a2e4d230a0c9212a0fe6b481842d26f9c9af8d5a"
unset POS
for d in "$HOME"/keihan-tag-geodata/poi-position-audit-*; do
  [ -f "$d/position-report.json" ] || continue
  if [ "$(sha256sum "$d/position-report.json" | cut -d ' ' -f 1)" = "$EXPECTED" ]; then
    POS="$d"
    break
  fi
done
OUT="$HOME/keihan-tag-geodata/poi-position-unavailable-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/poi-position-unavailable.py "$STAGING" "$AREA" "${POS:?fixed position report not found}" "$OUT"
```

通信不要、空き1GiB以上。入力SHAと件数を実行前後に照合する。合成試験で片端・両端不明、同じ型付きIDの延べ件数と固有件数、元分類保持を確認する。実測未実施。正式規則・固定59駅を変更しない。
