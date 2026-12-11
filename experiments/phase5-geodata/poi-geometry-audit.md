# POI形状の組立前検査

#412 F3。Wikidata取得とは独立。固定中間DBと報告SHAを照合し、POI候補の全way・relation、及び全multipolygonを読み取り専用で検査する。境界外も含む中間DBの分類であり、全multipolygonとPOI relationの集計は重複する。

wayはnodeの存在、順序、開閉、連続重複、閉路の退化を分類する。multipolygonはouter/innerを別に扱い、端点node IDの一致だけで分割wayを接続する。逆向きのwayにも対応する。枝分かれ、未閉鎖、重複member、共有node、欠落、空のouterを区別する。空role・子relation・補助nodeは推測せず未対応とする。閉じたnode列は面の妥当性を意味しない。自己交差、座標重複、面積、穴の内包、面の意味、境界内外の精密判定は後続。重心や入口を作らず、実体名寄せも行わない。発令可否は全件false。入力DBは変更しない。

## 実行

独立レビュー・マージ後に実行する。追加パッケージ・通信不要、最低1GiBの空き容量が必要。

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
GEOMETRY="$HOME/keihan-tag-geodata/geometry-audit-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/poi-geometry-audit.py "$STAGING" "$GEOMETRY"
cat "$GEOMETRY/geometry-audit-report.json"
```

報告は分類件数のみ。固定記録のway候補81235、relation候補404、全multipolygon548との件数照合を行う。CIの合成試験は端点の向き、閉路、欠落、枝分かれ、子relationなどの未対応判定と件数を確認する。実DBでの結果・性能は未確認。次に形状の幾何検査・面の意味の判断・名寄せ候補・入口対応を個別に進める。正式規則、固定59駅、実地利用は変更しない。
