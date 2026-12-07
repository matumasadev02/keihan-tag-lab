# 座標距離警告17組の優先度監査（#39、未採用）

入力固定: `bf3583c83990aa4f4c341abf86e74cb91a941658`。stations / rail-edges / distance-provenance の blob SHA はそれぞれ `3ea50316c987e6c33746fc77c18bd094747fb7d9` / `efb6d6465d26d7877e9524a57683ff75072cc0c2` / `dbaa302984f26cc770bff6bc5ceb247daa046b8a`。現行59駅・122有向辺を取得し、半径6371kmの大円距離と路線内の営業キロ差を独立にJS計算。丸め前の大円距離が営業キロを超えた辺だけを抽出し、路線と無向端点で集約。座標値や営業キロを変更しない。

## 結果（差の大きい順）

| 路線 | 端点ID | 営業キロm | 座標距離m | 超過m | 超過率 | 来歴 | 有向辺数 |
|---|---|---:|---:|---:|---:|---|---:|
| jr_sagano | jr_saga_arashiyama / jr_uzumasa | 1700 | 1938 | 238 | 14.0% | secondary | 1 |
| hk_senri | hk_awaji / hk_suita | 2500 | 2686 | 186 | 7.4% | secondary | 2 |
| jr_kyoto | jr_shinosaka / jr_suita | 3800 | 3979 | 179 | 4.7% | secondary | 1 |
| kh_main | kh_kyobashi / kh_noe | 1600 | 1722 | 122 | 7.6% | operator | 2 |
| kh_main | kh_kitahama / kh_temmabashi | 800 | 919 | 119 | 14.9% | operator | 3 |
| hk_kyoto | hk_minase / hk_takatsukishi | 5100 | 5207 | 107 | 2.1% | secondary | 1 |
| hk_kyoto | hk_minase / hk_oyamazaki | 2000 | 2087 | 87 | 4.3% | secondary | 1 |
| kh_main | kh_kyobashi / kh_temmabashi | 1700 | 1762 | 62 | 3.6% | operator | 5 |
| kh_oto | kh_demachiyanagi / kh_sanjo | 2300 | 2358 | 58 | 2.5% | operator | 3 |
| kh_uji | kh_rokujizo / kh_uji | 4500 | 4545 | 45 | 1.0% | operator | 1 |
| jr_kyoto | jr_nagaokakyo / jr_yamazaki | 4000 | 4041 | 41 | 1.0% | secondary | 1 |
| kh_main | kh_kitahama / kh_yodoyabashi | 500 | 540 | 40 | 7.9% | operator | 3 |
| kh_main | kh_shichijo / kh_tofukuji | 900 | 937 | 37 | 4.1% | operator | 2 |
| kh_main | kh_fushimi_inari / kh_tofukuji | 1500 | 1536 | 36 | 2.4% | operator | 2 |
| jr_nara | jr_kyoto / jr_tofukuji | 1100 | 1123 | 23 | 2.1% | secondary | 2 |
| kh_main | kh_gion_shijo / kh_shichijo | 1600 | 1619 | 19 | 1.2% | operator | 3 |
| kh_main | kh_shichijo / kh_tambabashi | 5700 | 5710 | 10 | 0.2% | operator | 1 |

集約17組・34辺で既存 #37 の警告件数と一致。上位の差は駅座標の基準点・転記元・営業キロの尺度を優先確認する候補であって、誤座標の確定ではない。営業キロが0.1km精度であること、端点が駅中心・改札・ホーム等のどれか不明であること、営業キロが物理線路長ではないことを分ける。

## 次の照合手順と判断境界

1. 全17組の端点の座標出典・座標系・測定対象を記録。国土数値情報の鉄道データ等の駅区間形状の代表点は別尺度として比較し、座標の正解とは断定しない。
2. 京阪は公式営業キロ表を再照合、JR/阪急は一次資料を確保して両端の累積値を照合。営業キロ丸め幅を考慮しても差が残る候補を優先する。
3. 位置の定義を明確にした別候補値を用意し、徒歩大円距離制約・観測境界への影響を回帰検証。実地の歩行安全・出入口・ホームは #41。
4. 原典未照合の値を自動修正しない。個別値修正は根拠・差分・回帰テストを別data PRへ。

今回はGitHubの固定JSONを用いた独立計算のみ。一次資料照合、実地測定、座標修正、Node CLIの再実行は未実施。#39はOpen維持。PR #121の時刻来歴修正と独立。
