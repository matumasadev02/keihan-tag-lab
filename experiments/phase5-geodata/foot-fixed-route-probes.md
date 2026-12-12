# 固定3駅の徒歩経路診断

#412 F5、#511/#514/#521。京都・高槻・大阪の固定JR駅を結果を見る前に選ぶ。B2/B3の固定接触根拠から各駅1件の隣接グラフnodeを決定的に選択し、駅代表座標から半径1km内の既存点候補のうち同一node IDがグラフにある最初の3件までを経路探索する。最大18件。駅所属を仮定した研究用診断であり、開始nodeは出入口そのものでも駅内部でもない。近接による辺追加なし。通行許可・実地到達性は未確認。入れ子制限があれば経路を返さない。正例を得られなくても結果を保持し、F5完了扱いしない。

```bash
mkdir -p "$HOME/keihan-tag-validation"
python3 -B experiments/phase5-geodata/foot-fixed-route-probes.py "$HOME/keihan-tag-validation/routes-$(date -u +%Y%m%dT%H%M%SZ).json"
```

実データ未実行。B2E/B3E版、明示駅所属根拠、統合検索への経路接続は別途。正式規則変更なし。
