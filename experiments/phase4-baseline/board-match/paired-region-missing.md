# 区域観測欠測の固定条件比較（研究用）

Refs #40 #316 #312。基準main e96d57ed56f61fb853c1959d97bfb8947873e5a3。同一盤面、同一配置、同一時刻、同一シード、P01/P03、D027無ポイント、ミッションなし。標準配置と #359 の近接配置（Y徒歩追加なし）、2/3チーム各5シード、2条件の40試合。公開時刻1680/1740秒、観測遅延30秒、鮮度300秒を固定し、全回欠測だけを変更する。通常観測側も車内等により不明となり得る。公開なし/周期変更/実通信断/位置公開の正式採用とは異なる。

各試合の通常完了・保留・例外・失敗、予定の公開回数（競技停止前）、実際の区域判明/不明、確保/上限イニング、役割別連続同駅滞在と得点差・順位を記録。欠測側で区域の判明があれば失敗。公開属性の検査を行う。競技停止後の公開を含めない。通常完了同士のみの対応差と除外数を群別に記録。固定標本の記述比較であり、確保差0や全回不明の条件から公開の無効性・漏洩なし・公平性を一般化しない。

#375の summarizeMatch を再利用できるようCLIの実行条件とexportを追加。既存の出力に役割名 role を追加（#375 P3）。既存の指標計算・判定・データは変更しない。

```sh
node experiments/hankyu-time-match-pilot/stagnation-metrics.mjs --self-test
node experiments/phase4-baseline/board-match/paired-region-missing.mjs --self-test
node experiments/phase4-baseline/board-match/paired-region-missing.mjs > /tmp/region-missing.json
```

作成時点: JavaScript関数実行で既存自己点検5件、新規3件（対応組除外、通知件数、欠測漏洩拒否）成功。新規40試合・CLI・実ログ・CI・独立レビュー・Node22全体回帰未実施。結果の永続保存は#374の方針に従い別途確認。資源・安全の比較は独立作業。
