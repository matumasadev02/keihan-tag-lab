# 直接対象属性の正例診断

#412 F6、#518/#534。固定点・面と既存属性からP180/P547の非推奨でない直接参照を集計し、型付き地物数が最大の対象QIDを各属性1件選ぶ。同数はQID辞書順。検索処理で件数と根拠を照合する。QIDが得られない属性は欠測として保持。事前固定の選択規則による実データ診断で、評価用の独立対照ではない。外部通信、地物の真偽・所属判断、発令なし。

```bash
python3 -B experiments/phase5-geodata/direct-target-positive-probes.py "$HOME/keihan-tag-validation/direct-target-probes-$(date -u +%Y%m%dT%H%M%SZ).json"
```
実データ未実行。正式規則変更なし。
