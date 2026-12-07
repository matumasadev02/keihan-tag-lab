# 距離データと来歴の整備（RG03・RG11、#19）

基準版 `6d825914e33891dd48ce0cb2c8c9eb212a2b62a8`（59駅・122鉄道辺・21徒歩辺）。[補助データ](../data/keihan-3way/distance-provenance.json) を追加し、既存の3 JSONと運行パターン、正式ルール・判断ログを変更しない。営業キロは運賃上の距離程であり、実測線路長・座標距離・ゲームの費用ではない。#21 の比較用入力候補。

## 1. 距離の尺度と根拠

各路線の盤面駅について公開表の累積営業キロを整数m（元資料は0.1km単位）で保持し、同一路線上の区間距離を端点差の絶対値とする。駅間を独立に丸めず、並行する系統・種別でも同じ経路上の端点なら同じ距離となる。線路経路の異なる並行サービスや環状線の反対経路を扱う場合は経路IDを導入する。駅を飛ばす列車でも経由線路が同一なら距離は変わらない。阪急梅田〜十三は運行上の通算距離、京阪三条〜出町柳は淀屋橋基準で通算。路線をまたぐ場合に異なる原点の累積値を直接引かない。

| 対象 | 出典 | 区分 |
|---|---|---|
| jr_kyoto | [東京（東海道本線）基準](https://kippu-navi.com/data/lines/%E6%9D%B1%E6%B5%B7%E9%81%93%E6%9C%AC%E7%B7%9A) | 二次資料 |
| jr_loop_north | [天王寺（鶴橋・京橋経由）基準](https://kippu-navi.com/data/lines/%E5%A4%A7%E9%98%AA%E7%92%B0%E7%8A%B6%E7%B7%9A) | 二次資料 |
| jr_osaka_east | [久宝寺基準](https://kippu-navi.com/data/lines/%E3%81%8A%E3%81%8A%E3%81%95%E3%81%8B%E6%9D%B1%E7%B7%9A) | 二次資料 |
| jr_sagano | [京都基準](https://express22.xsrv.jp/maintarminal/jrsagano/) | 二次資料 |
| jr_nara | [京都基準](https://express22.xsrv.jp/maintarminal/jrnara/) | 二次資料 |
| hk_kyoto | [大阪梅田（運行上の通算、十三以西を含む）基準](https://express22.xsrv.jp/maintarminal/hkykyoto/) | 二次資料 |
| hk_senri | [天神橋筋六丁目基準](https://express22.xsrv.jp/maintarminal/hankyusenrilineguide/) | 二次資料 |
| hk_arashiyama | [桂基準](https://express22.xsrv.jp/maintarminal/hankyuarashiyamalineguide/) | 二次資料 |
| kh_main | [淀屋橋基準](https://www.keihan.co.jp/traffic/ticket/information/kirotei.html) | 事業者公式 |
| kh_oto | [淀屋橋（本線から通算）基準](https://www.keihan.co.jp/traffic/ticket/information/kirotei.html) | 事業者公式 |
| kh_uji | [中書島基準](https://www.keihan.co.jp/traffic/ticket/information/kirotei.html) | 事業者公式 |

2026-12-02に上記の距離表を閲覧。京阪は公式、JR・阪急は二次資料（JR京都線・環状線・おおさか東線はJR時刻表2025年10月号を出典とする表）。掲載値の適用期間や一次資料との全件照合は未確認。二次資料の停車種別や運転本数は転用しない。営業キロは全122鉄道辺に算出可能（公式53辺・二次資料69辺）。運行時分、徒歩距離、駅座標は別精度。

## 2. 座標距離との比較

大円距離は半径6371km、表示はm単位の丸め。営業キロが座標距離より短いものは、丸め前の大円距離で警告する。公式営業キロ自体を座標距離で上書きしない。営業キロの定義・丸め、座標が指す地点の差が原因になり得るため、物理距離を保証する検査とは別に扱う。

| 路線・端点 | 営業キロ換算m | 大円距離m |
|---|---:|---:|
| jr_kyoto: jr_shinosaka — jr_suita | 3800 | 3979 |
| jr_kyoto: jr_yamazaki — jr_nagaokakyo | 4000 | 4041 |
| jr_sagano: jr_uzumasa — jr_saga_arashiyama | 1700 | 1938 |
| jr_nara: jr_kyoto — jr_tofukuji | 1100 | 1123 |
| hk_senri: hk_awaji — hk_suita | 2500 | 2686 |
| hk_kyoto: hk_takatsukishi — hk_minase | 5100 | 5207 |
| hk_kyoto: hk_minase — hk_oyamazaki | 2000 | 2087 |
| kh_main: kh_temmabashi — kh_kyobashi | 1700 | 1762 |
| kh_main: kh_kyobashi — kh_noe | 1600 | 1722 |
| kh_main: kh_fushimi_inari — kh_tofukuji | 1500 | 1536 |
| kh_main: kh_tofukuji — kh_shichijo | 900 | 937 |
| kh_main: kh_shichijo — kh_gion_shijo | 1600 | 1619 |
| kh_oto: kh_sanjo — kh_demachiyanagi | 2300 | 2358 |
| kh_main: kh_yodoyabashi — kh_kitahama | 500 | 540 |
| kh_main: kh_kitahama — kh_temmabashi | 800 | 919 |
| kh_main: kh_tambabashi — kh_shichijo | 5700 | 5710 |
| kh_uji: kh_rokujizo — kh_uji | 4500 | 4545 |

34辺（端点・路線で縮約すると17組）の警告。これは距離の測量結果ではなく、端点・尺度の再確認対象。基礎移動・速達性の課金式や安全な徒歩ルートの正式採用には使用しない。

## 3. 来歴の境界

補助ファイルは全駅座標・鉄道時分/間隔・徒歩距離/時間について、旧データ由来の未確認値と既存調査上の根拠を区別する。未確認値を捏造した確認日や実測に変えない。阪急の準急1便・代表間隔は既存運行パターンを参照、JR奈良線快速・京阪快速急行の配分近似を区別。既存徒歩の島本〜水無瀬は過去の公式案内参照記録のみで、今回はPDFを再照合していない。東福寺の徒歩時間は構内移動緩衝。その他の徒歩値・駅座標は原典未照合の旧近似として保持。候補の北浜徒歩はPR #36の実験側にあり採用しない。時間帯・方向の既存近似を維持し、有効期間不明はnull。

## 4. 検証

`node scripts/distance-provenance.mjs` は現行グラフと補助データを照合し、全辺の距離・出典・警告・来歴を出力する。構造CIの恒久テストを追加し、件数固定を避けて実データとの完全参照・非負累積値・正の区間距離・原典参照・並行辺の距離一致・来歴の陳腐化を検査する。今回GitHub取得の現行JSONで同一導出関数をJS実行済み。Node CLIと恒久CIはPR上で確認する。残り：一次資料照合（JR/阪急）、座標の基準点と全徒歩実経路、実ダイヤ・時間依存比較。距離基準・費用方式の採用は#21、RG05/06/07/10/12/13は#19の後続で追跡する。

## 5. #39 優先1の追補（2026-12-07）

同じ会社・路線・種別・系統（明示serviceId、または既存のfallback）内の連続する盤面区間について、内点の隣接駅の累積営業キロが内点より一方は小さく、他方は大きいことを検査する。辺の並び・向きに依存しない。異なる路線の原点をまたいで比較せず、物理停車列・未収録駅の正しさや一次資料との一致は保証しない。環状・折返し・分岐等を導入する場合は経路ID等を含む別モデルで再検討する。

repository型出典はチェックアウト内の相対パスで実在する通常ファイルに限定し、絶対パス・親参照・ディレクトリ・チェックアウト外のシンボリックリンクを拒否する。資料の内容・公式URLの現在性は別途検証する。

基準mainのJSONとGit treeを使ったJS事前照合では26の路線別系統グループ、96内点、repository型出典3件（2ファイル）に矛盾なし。恒久Node回帰テストと独立レビューで確認する。営業キロ値・座標・ダイヤ・正式ルールは変更しない。#39の残課題は継続。
