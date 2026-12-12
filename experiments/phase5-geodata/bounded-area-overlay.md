# 固定102wayの面検索拡張比較

#412 F3/F6、#533。実測97件の閉輪候補を無条件採用せず、固定監査報告のSHAを照合。城・史跡・礼拝施設・噴水・運動施設の限定タグ値を試験し、学校等と私的アクセスのタグ、既存線状競合を除外。既存のplanar形状検査・bbox境界を再実行し、元DBと重複しない研究用の別出力を作る。全候補missionEligible=false、面の経路はunknown。許可・安全の確認ではない。既存検索への投入は実測レビュー後。

```bash
python3 -B experiments/phase5-geodata/bounded-area-overlay.py "$AUDIT" "$HOME/keihan-tag-validation/area-overlay-$(date -u +%Y%m%dT%H%M%SZ).json"
```

AUDITは固定way-audit.jsonの絶対パス。実DB未実行、正式規則変更なし。
