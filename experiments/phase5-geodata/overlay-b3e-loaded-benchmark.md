# F6/F7 同一ロード環境の限定統合ベンチマーク

#412 #558。固定overlay 56面・点/面DB・属性・B3E・観測報告を同じロード環境で扱う。意味6種（タグ、城overlay、名称、分類、描写、記念）、3駅点空間2種（複数地点、空）、3駅の固定観測地物経路3種、各3回計33測定。経路は各駅の最初の選定地物・最小始点ID（結果で選ばない）を名前照合し実往復18方向、前回全経路結果と一致を確認。p95全体/種類別、RSS、起動/終了、結果SHAを記録する。固定型付きID・観測頂点の再生であり、任意属性からの候補選択・一般の経路条件検索ではない。overlayは意味検索のみ、面空間検索なし。統合DB構築30分/RSS2GiB条件も別途評価する。今回の2秒判定だけでF7完了としない。実地適格性変更なし。

```bash
python3 -B experiments/phase5-geodata/overlay-b3e-loaded-benchmark.py "$OBSERVATION" "$OVERLAY" "$GRAPH" "$RESULT/overlay-b3e-loaded-benchmark.json"
```

実DB未実行。既存の終了条件、正式規則・固定59駅・最終評価ロック変更なし。
