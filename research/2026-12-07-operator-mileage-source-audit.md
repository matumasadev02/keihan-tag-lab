# 営業キロ一次資料照合：阪急全盤面駅とJR資料の範囲（#39、未採用）

基準main `bf3583c83990aa4f4c341abf86e74cb91a941658` のdistance-provenance.jsonと比較。2026-12-07閲覧。営業キロは物理線路長や座標距離、移動費用ではない。

## 阪急：事業者公式の駅間表を確認

- [阪急電鉄 営業キロ程表・2023年4月1日改定](https://www.hankyu.co.jp/files/upload/topics/230117Bar/230117_kt.pdf) p.1。表の抽出テキストとページ画像を確認。京都線は大阪梅田行、千里線は天六行と淡路行（淡路〜天六3.5）、嵐山線は桂行を使用。表は経路が2つある場合に最短キロ程を表示するので、路線内で原点から同一路線に沿う場合にのみ累積値と比較。
- [阪急阪神HD 2026年5月21日決算説明会資料](https://www.hankyu-hanshin.co.jp/2026/05/e146a1bcadb92d4e82a08c83fb412002263bdf71.pdf) 印刷p.32で3路線の全線営業キロ（47.7、13.6、4.1km）を確認。駅別の最新値全件は2023年表に基づく照合であり、2026年資料で駅間全件を再保証したとは扱わない。

| 路線 | 盤面駅ID | 公式表・原点からkm | 現行m | 差m |
|---|---|---:|---:|---:|
| hk_kyoto | hk_osaka_umeda | 0.0 | 0 | 0 |
| hk_kyoto | hk_juso | 2.4 | 2400 | 0 |
| hk_kyoto | hk_awaji | 6.6 | 6600 | 0 |
| hk_kyoto | hk_minami_ibaraki | 15.3 | 15300 | 0 |
| hk_kyoto | hk_ibarakishi | 17.2 | 17200 | 0 |
| hk_kyoto | hk_takatsukishi | 23.0 | 23000 | 0 |
| hk_kyoto | hk_minase | 28.1 | 28100 | 0 |
| hk_kyoto | hk_oyamazaki | 30.1 | 30100 | 0 |
| hk_kyoto | hk_nagaoka_tenjin | 34.1 | 34100 | 0 |
| hk_kyoto | hk_katsura | 40.4 | 40400 | 0 |
| hk_kyoto | hk_omiya | 45.7 | 45700 | 0 |
| hk_kyoto | hk_karasuma | 46.8 | 46800 | 0 |
| hk_kyoto | hk_kyoto_kawaramachi | 47.7 | 47700 | 0 |
| hk_senri | hk_tenjinbashisuji6 | 0.0 | 0 | 0 |
| hk_senri | hk_awaji | 3.5 | 3500 | 0 |
| hk_senri | hk_suita | 6.0 | 6000 | 0 |
| hk_senri | hk_minami_senri | 10.2 | 10200 | 0 |
| hk_senri | hk_kita_senri | 13.6 | 13600 | 0 |
| hk_arashiyama | hk_katsura | 0.0 | 0 | 0 |
| hk_arashiyama | hk_arashiyama | 4.1 | 4100 | 0 |

20路線別駅エントリ（原点3を含む、非ゼロ17）全一致。現行の阪急営業キロの数値修正は不要と判断できるが、一次資料へのsourceId切替はPR #121の同一ファイル編集を避けるため後続data PR。2023年以降の駅間変更有無を独立レビューで確認し、必要なら最新営業規則別表で補強。

## JR：公式資料が保証する範囲

[データで見るJR西日本2026 営業線区](https://www.westjr.co.jp/company/info/issue/data/pdf/data2026_07.pdf) 印刷p.54–57（PDF 2ページ、画像確認）。奈良線京都〜木津34.7km、東海道線米原〜神戸143.6km、山陰線京都〜幡生673.8km、大阪環状線天王寺〜新今宮20.7km、おおさか東線の区分新大阪〜鴫野9.4km・放出〜久宝寺9.2km。盤面は各線の部分区間であり、線区合計から中間駅の距離を復元できない。おおさか東線の線区区分・共用区間と現行の久宝寺基準の通算値は同一尺度と決めつけない。

[JR西日本きっぷのルール 2026年3月号](https://www.jr-odekake.net/ticket/guide/ebook/pages_2603/pageindices/index18.html) は時刻表の営業キロ欄からの算出方法を説明。JR時刻表の該当路線・版を特定して現行25路線別駅エントリ（原点を含む）の値を個別照合することが残課題。今回、駅別一次資料の全件は取得できていない。二次資料を一次資料と誤認せず、数値・出典区分を変えない。

## 検証と残課題

阪急の公式表の転記値を独立JS計算で現行整数mへ換算し差0を確認。JRは資料の範囲確認のみ。数値修正、来歴JSON更新、正式ルール変更、実地検証、Node実行はなし。#39 Open維持。