# G8/G9追加運行位相感度（#39、未採用）

#191の候補・物理停車・乗降制限の意味を維持し、seedを20261202から20261203へ、開始時刻を3600秒から3900秒へ変更した。二つの因子を同時に変えた追加条件であり、各因子の効果を単独に同定する実験ではない。RHK/ALLそれぞれG8 2550・G9 2450共通OD、計10000比較。全件不変・到達不能化0。RHKは再探索0、ALLはG8/G9各7再探索し同着。前回の全盤面と合わせ、二つの合成条件でG8/G9の最早到着不変を確認。全シード、全時刻、代替経路、対戦影響を保証しない。

```sh
node experiments/board-station-access/verify-groups-phase.mjs RHK
node experiments/board-station-access/verify-groups-phase.mjs ALL
```

V8で全比較実行済み、独立Node/CI未確認。公式ダイヤ・本番データ・正式ルール変更なし。
