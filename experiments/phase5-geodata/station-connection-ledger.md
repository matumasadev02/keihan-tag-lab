# 固定駅接続台帳の初期実装

#412 F3/F5、#521。固定B2/B3と出入口接触JSONLを照合し、59駅全件の近接候補と同一node IDのグラフ存在を記録。所属と通行条件は未知のまま、researchConnectedCount=0。B2E/B3Eおよび明示根拠の投入は後続。実測未実施、通信・正式規則変更なし。

```bash
python3 -B experiments/phase5-geodata/station-connection-ledger.py "$HOME/keihan-tag-geodata/station-ledger-$(date -u +%Y%m%dT%H%M%SZ).json"
```
