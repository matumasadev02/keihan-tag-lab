# N02駅形状照合ツール（#39、調査用）
公式仕様 https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html のGeoJSON駅レイヤを対象。ZIP本体は未取得。UTF-8駅GeoJSONを展開し、明示的に確認した対応表を次の形式で用意する（下記は架空値）。
```json
[{"stationId":"現行ID","stationCode":"N02_005cの値","name":"N02_005","company":"N02_004","line":"N02_003"}]
```
`node experiments/station-coordinate-audit/run.mjs STATION.geojson mapping.json`
駅形状と対応表のSHA256を出力。WGS84経度・緯度順のLineString限定、球半径6371000mの大円距離と球面線形補間で線分長中点を求める。複数一致形状は別々の候補、未一致はunmatched。MultiLineString等は未対応として明示エラー。駅コードだけでなく事業者・路線・名称の一致を要求。候補点は実際の改札・ホームではない。実際の対応表・ZIP未取得のため個別駅の照合や修正は未実施。Node CLI・全テスト未実行。V8合成回帰結果: 3/3。#129 P3の距離尺度固定を実施。
