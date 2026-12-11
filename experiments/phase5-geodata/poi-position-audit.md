# POI対応候補の位置関係診断

#412 F3。#488の高速化・全行一致記録を先に統合する。固定中間DB、面候補DB、高速化後の対応候補DBのSHAを照合し、同一QIDを共有する複数POIの組と直接member候補を別々に集計する。対象は34 QIDと119 member行であり、網羅的な近傍検索ではない。点は中間DBの境界内node、面は既存の面候補DBでbbox-containedのものだけを使う。点同士は球面距離、点と面は穴を含む整数座標の内外判定、面同士は外接矩形の重なりだけを判定する。面同士の厳密な交差は未実装。未格納・境界外・未対応形状は位置不明とする。同一IDは別途記録し、QID一致や位置一致だけで同一実体と認定しない。最大10万組で停止する。元DBの更新・実地利用判断・正式規則変更は行わない。

## 実行（#488と本PRの独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
AREA="$HOME/keihan-tag-geodata/area-20261211T105429Z"
EXPECTED="0a01a4ed943cff132fc998c120b60b643766491c2ced2d285559a52d2dfcc99d"
unset LINKS
for d in "$HOME"/keihan-tag-geodata/identity-links-indexed-*; do
  [ -f "$d/poi-identity-links.sqlite" ] || continue
  if [ "$(sha256sum "$d/poi-identity-links.sqlite" | cut -d ' ' -f 1)" = "$EXPECTED" ]; then
    LINKS="$d"
    break
  fi
done
OUT="$HOME/keihan-tag-geodata/poi-position-audit-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/poi-position-audit.py "$STAGING" "$AREA" "${LINKS:?indexed DB not found}" "$OUT"
```

通信・追加パッケージ不要。1GiB空き容量。点と面の穴・境界・比較上限、点距離とbbox分類を合成試験する。実データ未計測。
