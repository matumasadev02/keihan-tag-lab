# keihan-tag-lab

JR西日本・阪急電鉄・京阪電車の京阪3wayエリアを舞台に、新しい鬼ごっこのルールを設計するためのリポジトリです。

ルールの設計に使う言葉は[用語集](GLOSSARY.md)にまとめています。新しい用語は用語集に追加します。

| データ | 内容 |
|---|---|
| [データ仕様](data/keihan-3way/README.md) | グラフの無向解釈、直通・乗換ルール、スキーマ、徒歩収録基準 |
| [駅](data/keihan-3way/stations.json) | 59駅のID、駅名、事業者、所属路線、緯度・経度 |
| [鉄道接続](data/keihan-3way/rail-edges.json) | 108件の接続。接続駅、事業者、路線、列車種別、所要時間、運転間隔 |
| [徒歩接続](data/keihan-3way/walk-edges.json) | 21件の接続。接続駅、距離、所要時間、補足 |

鉄道の所要時間・運転間隔と徒歩の所要時間は机上用の近似値です。

元データは [onigokko-rule-lab の `data/keihan-3way/`](https://github.com/matumasadev02/onigokko-rule-lab/tree/4d3a6bf93796c84d1e65b8191bf0d9c1341a08d6/data/keihan-3way) から取り込み、仕様整理と欠損補完を行っています。

## 展望・設計状況

最終目標はGM不要のWebアプリとしての公開。数理モデル・アルゴリズムとLLMを統合する。
初期モデルは逃走者のみが義務型メイン・任意型サブを持ち、メインは固定周期で発令し、達成期限は周期以内で個別設定する（重複なし）。サブは逃走者による任意要求に一本化し、独立型とメイン連動型を生成対象とする（B×C）。サブの提示は独立型・有効なメインに連動する型からカテゴリを選び、具体的課題をランダムに1件提示する（D009）。具体的な周期・期限・拒否・放棄・報酬などは設計中。

## ディレクトリ構成

| パス | 用途 |
|---|---|
| [VISION.md](VISION.md) | 展望・設計理念 |
| [GLOSSARY.md](GLOSSARY.md) | 用語集 |
| [docs/](docs/) | 合意したルール仕様 |
| [decisions/](decisions/) | 設計判断と経緯 |
| [research/](research/) | 仮説・数理モデル・調査 |
| [data/](data/) | 鉄道ネットワーク等 |
| [engine/](engine/) | ゲームエンジン |
| [simulation/](simulation/) | 対戦シミュレーター |
| [experiments/](experiments/) | 実験設定・結果 |
| [app/](app/) | Webアプリ |
| [tmp/](tmp/) | 参考・暫定資料 |

現在はルール設計段階であり、実装用ディレクトリは用途を示すREADMEのみ。

次の議題（進行案）: [サブミッションの拒否・放棄・ライフサイクル・試合構造・位置公開方式](docs/rules.md) を整理し、その後に時間パラメータを検討する。[初期レビューと対応状況](research/README.md#pr-1-のフォローアップ2026-11-30) を参照。
