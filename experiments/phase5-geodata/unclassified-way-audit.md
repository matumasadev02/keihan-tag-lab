# 意味未対応102wayの限定比較

#412 F3、#502/#511。固定の位置不明理由JSONLから102固有wayを抽出し、元wayタグ、閉じたnode列、欠測・境界を確認。既存の意味未対応判定を対照として、area=yesかつPOIタグを持ち、線状除外キーがなく、欠測・境界外・重複nodeのない閉じた輪を拡張分類候補とする。area未指定の閉じたPOIは区別。形状の妥当性（自己交差等）は未確認なのでDBへの追加なし。実測で拡張分類を評価してから採否判断。

```bash
python3 -B experiments/phase5-geodata/unclassified-way-audit.py "$HOME/keihan-tag-validation/way-audit-$(date -u +%Y%m%dT%H%M%SZ).json"
```
実DB未実行。正式規則・他レーン変更なし。
