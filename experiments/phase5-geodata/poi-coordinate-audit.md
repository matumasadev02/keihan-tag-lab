# POI閉路の座標検査

#412 F3、#449の構造検査を引き継ぐ。node ID列を固定中間DBの座標に対応させ、関西の局所範囲（経度134〜137度、緯度33〜36度）に限り、OSMの1e-7度格子へ戻して整数演算で平面上の交差・重複座標・退化・包含を検査する。格子外や座標不足は未対応。面積の実測値や測地線距離ではない。

wayの閉路、multipolygonの外周・内周を検査し、自己交差、隣接辺の重なり、輪の交差・接触、内周の所属先、同じroleの輪の入れ子を区別する。接触や入れ子を含む有効な形状も保守的に未対応とする。複雑な形状の計算量を制限するため、1対象500000回の辺・点比較を上限とし、超過は未検証として記録する。元の構造検査の返り値と分類は維持し、形状組立のnode列を再利用する。比較上限は処理時間そのものの保証ではない。

単純な閉路は面候補であってOSM上の面の意味を保証しない。wayのarea=yes/no/その他を別集計するが、それだけで利用可否・面としての採用を決めない。境界外を含む候補、全multipolygonとPOI relationの重複集計は前回と同様。自動修復、面の出力、名寄せ、徒歩経路、撮影許可、発令は未実施。固定中間DBを変更しない。

## 実行（レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
COORD="$HOME/keihan-tag-geodata/coordinate-audit-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/poi-coordinate-audit.py "$STAGING" "$COORD"
cat "$COORD/coordinate-audit-report.json"
```

追加パッケージ・通信不要、最低1GiB空き容量。合成テストは交差、重複、穴の外部配置、接触、入れ子、比較上限、DB座標対応を確認する。実データの処理時間や分類件数は未計測。将来は既存の幾何ライブラリとの比較、面の意味の判定、面の出力と境界処理を別途検証する。正式規則・59駅の固定盤面は変更しない。
