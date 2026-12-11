# POI面候補DB

#412 F3。#457の座標検査記録を先に統合する。固定中間DBを読み取り専用で再検査し、way・relation候補の座標分類とareaタグ件数が実測と一致することを確認する。全候補の型付きOSM IDと検査分類を残す。幾何検査で単純面候補となったもののうち、明示area=yes、試験的な少数のタグ組合せ、またはmultipolygonを面候補として別DBへ格納する。area=no、その他のarea値、線の意味を示す可能性のあるタグとの併存、未判定は格納しない。この判定表は研究用の限定案であってOSMの面判定を網羅しない。未格納は現実に面ではないことを意味しない。

座標は経緯度1e-7度の整数で保持し、外周と所属する内周をJSONとして格納する。rtree_i32で外接矩形を検索できるようにする。検索結果は矩形の交差候補のみで、面への包含や距離を示さない。抽出境界については外接矩形が内側・交差・外側のいずれかを記録し、切り取りや境界内への移動は行わない。元DBを変更しない。ライセンスODbL・出典・固定入力SHA・実行HEADを保持する。名寄せ・歩行・撮影許可・発令は未確認、全行発令可否false。外部幾何ライブラリとの比較は別工程。

## 実行（#457と本PRの独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
AREA="$HOME/keihan-tag-geodata/area-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/poi-area-db.py "$STAGING" "$AREA"
cat "$AREA/area-report.json"
du -h "$AREA"/*
```

SQLiteのrtree_i32を使用する。空き容量2GiB以上、通信不要。出力は面候補DBと集計報告。実データの格納数・処理性能は未計測。合成試験でタグ優先順位、格納除外、内周の所属、外接矩形検索を確認する。正式規則・59駅固定盤面の変更なし。
