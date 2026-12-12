# 固定駅出入口のrelation所属診断

#412 F3/F5、#521/#523/#534。実測の固定台帳SHAとstaging.sqliteを照合し、469出入口候補nodeの直接relation memberを確認する。駅施設候補のタグを持つrelationに限定し、型付きID、member role、ordinal、タグを保持。59駅全行を出力する。近接に基づく固定駅候補と、実際のrelation memberを混同しない。駅対応・所属確定・辺生成・通行許可への昇格なし。再帰relation探索なし。実測未実施。

```bash
python3 -B experiments/phase5-geodata/station-relation-audit.py "$OUT/station-ledger.json" "$HOME/keihan-tag-validation/station-relation-audit-$(date -u +%Y%m%dT%H%M%SZ).json"
```
OUTは固定#528実行ディレクトリ。正式規則変更なし。
