# 固定分類補完の取得処理

#412 F4、#517/#522/#525。オーナー提出済み候補・事前検査のバイトSHAを固定し、200件・4×50の完全一致だけ受け入れる。通常実行はオフライン検査のみ。取得は独立レビューとオーナーの別途明示了承後に限る。承認記録は運用上の宣言であり電子署名ではない。現時点では承認記録を作成しない。

```bash
python3 -B experiments/phase5-geodata/frontier-fixed-fetch.py "$OUT/frontier-candidates.json" "$OUT/frontier-preflight.json"
```

取得時は別途承認記録（schema=phase5-frontier-owner-approval-v1、candidateSha256、preflightSha256、budget=200、purpose=bounded-classification-completion-only、approved=true、ownerDecisionReference）を用意し、レビュー済み手順で --approval と --fetch を指定する。既存User-Agent、間隔、応答上限、最大再試行、受領記録を再利用する。固定保存先は $HOME/keihan-tag-geodata/frontier-fixed-round-20261212。同じマニフェストで未完バッチのみ再開。削除・別保存先で再実行しない。4バッチ終了後は追加要求しない。実取得・属性再抽出・比較未実施。正式規則変更なし。
