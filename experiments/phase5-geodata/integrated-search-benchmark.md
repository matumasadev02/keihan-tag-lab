# F7 基準統合検索の反復性能測定

#412 F7、#526/#540。固定9入力SHAを同一プロセスに読み込み、意味3・空間3・経路4条件×3回（30測定）を実行。全結果SHAの再現性、全体/種類別p95、各条件の件数・経路呼出/訪問頂点・未知/未試行、Linux peak RSS、起動/終了時間を保持する。検索時間と結果のハッシュは分ける。基準B2/B3の測定であり、56面overlay、B3E、完全な統合ビルドは後続。経路が実際に計算されたかを確認して評価し、未知のみの高速結果を完成扱いしない。性能測定後にキャッシュの必要性を判断する。

```bash
python3 -B experiments/phase5-geodata/integrated-search-benchmark.py "$RESULT/integrated-search-benchmark.json"
```

実DB未実行。正式規則変更なし。
