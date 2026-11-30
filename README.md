# keihan-tag-lab

JR西日本・阪急電鉄・京阪電車の京阪3wayエリアを舞台に、新しい鬼ごっこのルールを設計するためのリポジトリです。

ルールの設計に使う言葉は[用語集](GLOSSARY.md)にまとめています。新しい用語は用語集に追加します。

| データ | 内容 |
|---|---|
| [駅](data/keihan-3way/stations.json) | 58駅のID、駅名、事業者、所属路線、緯度・経度 |
| [鉄道接続](data/keihan-3way/rail-edges.json) | 73件の接続。接続駅、事業者、路線、列車種別、所要時間、運転間隔 |
| [徒歩接続](data/keihan-3way/walk-edges.json) | 15件の接続。接続駅、距離、所要時間 |

鉄道の所要時間・運転間隔と徒歩の所要時間は机上用の近似値です。

元データは [onigokko-rule-lab の `data/keihan-3way/`](https://github.com/matumasadev02/onigokko-rule-lab/tree/4d3a6bf93796c84d1e65b8191bf0d9c1341a08d6/data/keihan-3way) から、上記の項目を取り込みました。
