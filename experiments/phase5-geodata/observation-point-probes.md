# 観測候補点の限定比較

#412 #545 #548。固定45 artwork の近接上位3頂点を20m以内で比較し、固定京阪3駅については1km内の名称付き artwork/memorial/monument/wayside_shrine の先頭最大3件を経路結果と独立に選ぶ。駐車場・出入口・機微施設等の既知タグ除外。B3/B3E既存頂点で、incident footway/path/pedestrian とアクセス条件のヒントを要求。選定した地物-観測頂点の線分と、stagingの障害物等の選定タグを持つwayの線分・閉リング内部を照合する。関係面、障害物node、標高/階層、未収録、法的通行・滞在・視認性は未確認。欠測件数を保持し、衝突未検出を安全確認としない。接続辺なし、20mを歩行時間に加算しない。

3駅では経路探索前に最初の衝突未検出候補を固定し、12始点から最大36往復を比較。地物へ到達したとは扱わない。publicProposal=null、missionEligible=false。合成幾何試験のみ、実DB未実行。正式規則変更なし。

```bash
python3 -B experiments/phase5-geodata/observation-point-probes.py "$CONTACT" "$OPERATOR" "$GRAPH" "$RESULT/observation-point-probes.json"
```
