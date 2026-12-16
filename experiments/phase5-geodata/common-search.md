# F6/F7 共通検索の限定接続

Refs #412 #569 #570。採用候補の復号済み139501候補cacheを固定snapshotの全域意味検索に組み込む。駅半径の点検索は既存Rtreeを維持。共通入力はqueryId/snapshotId/scope/limit/filters、経路条件はroute={startPolicy,maxRoundTripSeconds}を追加。scopeはallまたはstationIds/radiusM。型付きID・名称・タグ・分類・描写・記念属性、出典、未知判定を維持。面overlayは全域意味検索と後述の面bbox候補検索に限る。経路条件では3駅まで、各駅先頭20意味マッチを距離順で評価、残りは未試行。任意の属性条件で選ばれた候補と固定観測報告の駅・地物IDを照合し、証拠のある組のみ全記録始点のB3E往復を実探索して前報告と完全一致を確認する。候補・始点欠測、未確認駅、到達不能、制限超過を区別。徒歩時間上限は駅出口/観測/再入場を含まない。範囲内の始点があっても全始点の成立や駅所属、利用許可、視認性を保証しない。confirmed-onlyは未知を返し、架空辺や近接接続は追加しない。

旧意味6・空間2要求と新経路6要求の計14要求×3、42測定を同一プロセスで実行。全反復の結果SHA一致、起動/cache構築/RSS/p95を記録。旧11要求とは別ワークロードで直接高速化率を比較しない。任意query JSONの単発実行にも対応。入力・snapshot固定、元DB非変更。cacheは同一プロセス・同一snapshot限定、候補数上限を固定。分類/描写の追加確認、正確な面の空間検索、新規観測根拠収集、統合DB構築性能、一般の経路計算、実地適格性は後続。実入力未実行、正式規則・他レーン・最終評価ロック不変。

```bash
python3 -B experiments/phase5-geodata/common-search.py \
 "$OBSERVATION" "$OVERLAY" "$GRAPH" "$RESULT/common-search.json" \
 --suite --root "$GEODATA"
```

単発の場合は --suite の代わりに --query ABSOLUTE_QUERY.json。例（snapshotは固定値）:

```json
{"queryId":"example","snapshotId":"aa7fc3d25ee779fd83ab22db99369aceaa116c69f7f3fd7dbf5931f0b927d3a7","scope":{"stationIds":["kh_gion_shijo","kh_rokujizo"],"radiusM":1000},"limit":20,"filters":{"tag":{"key":"tourism","value":"artwork"}},"route":{"startPolicy":"recorded-hint-research-only","maxRoundTripSeconds":600}}
```

## 終了条件の追加確認（旧14要求とは別）
#412 #575。 --coverage-suite は固定6要求×3。既存報告で正例があった分類Q860861と記念Q1119956、描写の従来負対照Q1119956、固定3駅半径5000mの面bbox検索（城タグ、京都名称、空対照）を実行する。旧14要求は変更せず、18測定を旧42測定と混ぜない。描写の正例は元の直接対象診断で得られていないため捏造しない。追加属性取得の承認ではない。

scopeに geometry="area-bbox" を加えると、点ではなく面の外接矩形と駅半径を囲む保守的な緯度経度矩形の交差候補を返す。面への正確な距離や円・面の交差ではない。型付きID、overlay出典、未知属性を維持。routeとの併用は拒否。全結果のdistanceM=null、routeStatus=unknown-connection、missionEligible=false。旧面/点データは変更しない。単発 --query は絶対パス・非リンク・出力分離・前後SHA検査を統一（#572 P3）。

```bash
python3 -B experiments/phase5-geodata/common-search.py \
 "$OBSERVATION" "$OVERLAY" "$GRAPH" "$RESULT/search-exit-coverage.json" \
 --coverage-suite --root "$GEODATA"
```

実DB未実行。正確な面幾何、描写正例、第三駅の観測往復、統合DB構築、実対戦・通知は未完。正式規則・固定59駅・他レーン・最終評価ロック不変。
