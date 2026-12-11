# 固定徒歩網の有界経路探索

#412 F5。B2/B3の固定DBと中間DBを読み取り専用で照合し、指定された2個の既存node ID間の最短距離をDijkstra法で探索する。最大5km・5万頂点、歩速1.2m/sは暫定研究仮定。到達、距離上限、件数上限、候補頂点なし、制限除外、非到達を区別する。駅代表座標から近接頂点へ辺を作らない。経路の全辺と型付きIDを記録する。

中間DBのrestriction relationの直接member way/nodeを役割や適用条件にかかわらず一律除外する。これは過剰除外する比較用の処理で、歩行制限を正しく解釈するものではない。relation memberを含む制限は未対応として経路を返さない。元データにない制限、欠落、方向、信号、階段、改札、許可、安全性は未確認。無向の研究用経路のみ、実地利用や発令を認めない。

## 実行（独立レビュー・統合後）

```bash
python3 -B experiments/phase5-geodata/foot-bounded-route.py \
  "$STAGING" "$VAR" B2 START_NODE_ID GOAL_NODE_ID
```

STAGINGとVARは固定の中間・道路比較ディレクトリ。START_NODE_IDとGOAL_NODE_IDはB2のvertex表にある実IDへ置換する。現在は駅との対応がないため駅名を指定できない。通信不要。合成試験で最短経路、逆向き、制限除外、非到達、上限、未知頂点を検査する。実DB経路未計測、正式規則・固定59駅変更なし。
