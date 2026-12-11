# 徒歩網の分断診断

#412 F5。#480の固定実測記録が先に必要。元DBを読み取り専用で開き、既存辺から成分サイズ分布・上位20成分を再集計する。除外されたwayについて、既存成分に属するnode IDがいくつの異なる成分に接するかを道路種別・除外理由別に集計する。複数成分への接触は通行可能な橋渡しを意味せず、途中の制限や境界外・非連続区間を含み得る。辺を追加せず、法的通行・方向・駅接続・発令を判断しない。既存候補wayの区間除外は別の診断対象。

## 実行（#480と本PRの独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
FOOT="$HOME/keihan-tag-geodata/foot-topology-20261211T131454Z"
FRAG="$HOME/keihan-tag-geodata/foot-fragmentation-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/foot-fragmentation.py "$STAGING" "$FOOT" "$FRAG"
```

通信不要。固定入力SHAと元報告の項目、成分・辺・way件数を照合。合成試験では接触があっても成分を統合しないことを確認する。実データ未計測。正式規則と固定59駅は変更しない。
