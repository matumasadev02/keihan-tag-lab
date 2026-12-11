# POIの同一実体候補の整理

#412 F3/F4。固定中間DBと直接属性JSONLを照合し、OSMの型付きIDとwikidataタグを保持した対応表を別SQLiteに構築する。同じQIDを持つ複数の地物の件数、POI候補の件数、node/way/relationの型の数、Wikidata応答状態を集計する。同じ数値のOSM IDでも型が異なれば別物。元のPOI候補relationと直接memberが共に候補である場合は関係とQID一致・不一致・情報不足を記録する。同一実体の証明とはしない。

同じQIDを持つ対象やmemberを自動統合せず、地物の位置・役割・タグ・現地状況を確認するための候補として保存する。異なるQIDも同一実体でないことを保証しない。名前の類似、距離、面候補DBとの接続、属性の意味、外部取得、発令可否は別工程。境界外候補を含み、nodeのみ境界内フラグを持つ。CC0の名称・記述を複製せず応答分類のみを保持し、元OSMに由来する表はODbL・出典・固定入力SHAを明記する。全行missionEligible false。入力DB・JSONLを変更しない。

## 実行（独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
ATTR="$HOME/keihan-tag-geodata/wikidata-attributes-20261211T104717Z"
LINKS="$HOME/keihan-tag-geodata/identity-links-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/poi-identity-links.py "$STAGING" "$ATTR" "$LINKS"
cat "$LINKS/identity-link-report.json"
du -h "$LINKS"/*
```

空き容量1GiB以上、追加通信・パッケージ不要。合成試験で同じ数値の異なる型ID、同一QIDの複数候補、属性不一致・欠落、直接memberの関係を確認する。実DB構築・位置照合は未実施。正式規則・固定59駅の変更なし。
