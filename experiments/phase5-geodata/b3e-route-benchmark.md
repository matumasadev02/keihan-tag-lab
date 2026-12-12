# F7 B3E往復経路の反復性能

#412 #548 #549。固定33組の前回結果SHAから駅×方向別結果状態の各組を先に1件ずつ選択し、残りを固定ID順で埋める10要求。各要求で往復を3反復（30要求60方向）実際に探索し、以前の経路・距離・訪問量・不達理由との完全一致と反復SHAを確認。p95・RSS・起動終了を測定する。駐車場を含む旧端点は性能対照であり目的地採用しない。F7の全統合性能目標とは区別する。

```bash
python3 -B experiments/phase5-geodata/b3e-route-benchmark.py "$PRIOR" "$GRAPH" "$RESULT/b3e-route-benchmark.json"
```

実DB未実行。正式規則変更なし。
