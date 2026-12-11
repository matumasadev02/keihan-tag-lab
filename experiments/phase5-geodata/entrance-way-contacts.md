# 鉄道出入口候補の道路接触診断

#412 F5。#498実測記録の先行統合が必要。道路比較で得た469固有nodeを対象に、候補道路上の出現・直前直後のnode・B2/B3のway分類と既存頂点の有無を確認する。railwayタグ以外の既存node除外条件も別に確認し、他の制限が残る場合を区別する。出入口タグを外す操作は診断用の一時的な辞書だけに行い、DB・グラフを変更しない。近接で駅所属を確定せず、候補駅の重複を維持する。既存頂点に接しても辺は作らず、通行可能性・改札・方向・階層・制限relationは未確認。

## 実行（#498と本PRの独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
EXPECTED="98566ca48061210558dcaef1addc4f0738df851c183d469af984a917b82966d3"
unset VAR
for d in "$HOME"/keihan-tag-geodata/foot-road-variants-*; do
  [ -f "$d/road-variants-report.json" ] || continue
  if [ "$(sha256sum "$d/road-variants-report.json" | cut -d ' ' -f 1)" = "$EXPECTED" ]; then
    VAR="$d"
    break
  fi
done
OUT="$HOME/keihan-tag-geodata/entrance-way-contacts-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/entrance-way-contacts.py "$STAGING" "${VAR:?fixed report not found}" "$OUT"
```

通信不要、空き1GiB以上。固定報告・中間DB・B2/B3 DBを再ハッシュする。合成試験で隣接候補、私有制限、道路参照なし、辺不変を確認する。実測未実施。正式規則と固定59駅を変更しない。
