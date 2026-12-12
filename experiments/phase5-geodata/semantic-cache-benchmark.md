# F6/F7 固定検索の候補キャッシュ比較

#412 #564。#560と同じ固定11要求×3をbaseline/cached別プロセスで実行。既存報告SHA 48104ffa81f04b1d6b58856dcd2f4fb2c2ed7ac225d16868c03d2685a7e97add、入力・snapshot・要求順・全結果SHA一致必須。結果キャッシュでなく復号済み139501候補をロード時に保持する一軸比較。空間/経路処理は変更しない。追加の意味6要求の診断計測でDB読み出し・復号を含むiterator時間と残余（意味評価・結果組立/整列・計測間接費）を分離する。個別の評価/整列の精密分解や永続タグ索引は別工程。診断計測はp95の33測定に混ぜない。キャッシュ構築秒、起動秒、測定時最大RSS、診断を含む最大RSS、終了秒を記録。DB容量は変更しない。別プロセスでもOSキャッシュ/負荷の影響が残るので目標の判定と因果評価を区別する。実DB未実行、2秒目標・固定条件変更なし、一般検索・統合構築の完了ではない。

```bash
for MODE in baseline cached; do
  python3 -B experiments/phase5-geodata/semantic-cache-benchmark.py \
    "$OBSERVATION" "$OVERLAY" "$GRAPH" "$PRIOR_BENCHMARK" \
    "$RESULT/semantic-cache-$MODE.json" --mode "$MODE" --root "$GEODATA"
done
```
