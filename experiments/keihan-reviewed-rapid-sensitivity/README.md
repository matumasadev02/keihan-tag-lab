# 快速急行4便の画像照合済み観測と方向別感度（#39）

固定main `94b1fa93834e903357753f69e287c11c8bcec75c`。[#208独立レビュー](https://github.com/matumasadev02/keihan-tag-lab/pull/208#pullrequestreview-6235992789) の3ページ画像照合を `../keihan-timetable-evidence/rapid-express-reviewed-evidence.json` に保存。歴史的な暫定採録JSON・収集計画は上書きせず、照合済み2枠（4便）のoverlayとして扱う。残り10枠未検証。画像照合の報告を記録したのであって今回の作成者による原本再取得ではない。

候補は baseline（両方向26分）、rapid3（既存の天満橋―京橋4→3分だけ）、reviewed（上り25分: 2,2,3,5,6,7、下り26分: 8,7,4,3,2,2）。#208で確認された分単位の盤面発→発/終端発→着の観測を、快速急行1系統の方向別合成時分にだけ適用する。片方向ごとに完全なcompiler出力を再生成・選択し、horizon切断も再計算する。起点位相、headway24分、停車余裕20秒、徒歩、他系統、緩衝を固定。実時刻位相・実ホーム・実秒単位停車時間・香里園の乗降は再現しない。

```sh
node experiments/keihan-reviewed-rapid-sensitivity/run.mjs
```

2 seed×3開始時刻×6方向付きOD×2移動候補=72 OD条件、3方式216探索。選択ODの感度のみで、全盤面ではない。作成時V8で取得した固定ソースのimport/exportを除去し依存関数を注入して実行。baseline比較: rapid3 改善9/悪化0/不変63、reviewed 改善5/悪化2/不変65。両方式とも到達性変化なし。位相・他系統・徒歩/緩衝不変の検査成功。Node CLI・CI・独立再現未実施。正式ルール、本番データ、compiler不変、#39 Open。次に差分ODの経路追跡・複数条件・残り10枠の収集を検討。研究候補の採用は別PR。
