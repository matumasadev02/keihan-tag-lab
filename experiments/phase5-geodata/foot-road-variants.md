# 道路種別4条件の接続性比較と駅周辺診断

#412 F5。Aは現行分類。B1はunclassifiedで明示foot許可のあるものを追加対象とし、B2はunclassifiedの既定通行仮定も含める。B3はB2にtertiaryを加える。すべて従来の通行・構造・方向・nodeの除外条件を維持し、共有node IDでのみ辺を作る。通行制限relationは未適用。各条件のDBは別保存し、Aの集計を固定実測と照合する。辺・頂点・最大成分の件数が減らないことを確認する。成分数や最大成分割合は単調とは限らない。

固定59駅の代表座標から100/250/500mの球面距離内の頂点数・成分数・最大成分への接触を集計する。500m内の鉄道出入口タグ（railway=subway_entrance/train_station_entrance）付きnodeについて、グラフに同一IDがあるかを記録する。現行node判定はrailwayタグを含むnodeを除外するため、この4条件では鉄道出入口タグ付きnodeの同一ID接触は期待しない。出入口周辺の接続候補の精査と、node判定の別条件比較が後続課題である。複数駅に近い場合は重複し得る。出入口の所属・改札・通行許可・近接点を結ぶ辺を推定しない。法的通行・移動時間・発令を保証しない。

## 実行（独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
VAR="$HOME/keihan-tag-geodata/foot-road-variants-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/foot-road-variants.py "$STAGING" "$VAR"
```

空き2GiB以上、通信不要。4条件を順次構築するため既存単一構築より時間がかかる。実データ未計測、正式規則と固定59駅を変更しない。
