# 固定駅周辺の意味属性検索

#412 F6、#518/#520。固定59駅IDの集合・半径（最大5km）・意味属性条件を指定し、駅ごとに点候補を返す。距離順は返却上限より前に適用。面は除外し、同じ地物が複数駅の結果に現れることを明示する。直線距離はgeometry内に記録し、経路距離はnullのまま。実測未実施。

```bash
python3 -B experiments/phase5-geodata/geodata-spatial-query.py --snapshot
python3 -B experiments/phase5-geodata/geodata-spatial-query.py --query "$HOME/spatial-query.json"
```

```json
{"queryId":"station-artwork","snapshotId":"REPLACE_WITH_SNAPSHOT_ID","scope":{"stationIds":["jr_kyoto"],"radiusM":1000},"limit":10,"filters":{"tag":{"key":"tourism","value":"artwork"}}}
```

検索要求JSONはリポジトリ外に保存する。正式規則・他レーン変更なし。
