# Phase 5 D/E — 4駅2チーム固定対照の初回接続結果

#396/#314/#430/#439/#440。対象実行HEAD `4e3bbddb1ed2786c8f77d1b304aaec2a91a36d43`。
[Node22 regression](https://github.com/matumasadev02/keihan-tag-lab/actions/runs/48745523249/job/149848042618) の成功およびログの `FOUR_STATION_MATCH_SUMMARY` を確認した。

| 指標 | 結果 |
|---|---:|
| 対応試合組（両側通常終了） | 4 |
| P02の固定訪問達成 | 4/8 |
| P04の固定訪問達成 | 8/8 |
| 試合単位の達成件数の対応差平均 (P04-P02) | 1 |

集計ログ: `{"pairs":4,"completePairs":4,"meanDifference":1,"achieved":{"P02":4,"P04":8}}`

開発シード100020〜100023、2チーム、鬼P01、遭遇denied、固定訪問条件。8試合16イニング。既存対戦ループと試合集計の接続、および実際に出力された区域通知のイニング別履歴変換・可能状態列挙を検査した。徒歩のみの合成盤面であり、絶対時刻の鉄道ダイヤを相対時刻へ変換する実装ではない。動的生成・新探索方策を通常対戦に適用していない。勝率・確保率・一般の方策優越は主張しない。生結果JSONの外部保管と再取得照合、ローカル再実行、最終評価は未実施。

再現: 対象実行HEADで Node22 を用い `node experiments/phase5-design/four-station-match-control.mjs > report.json`。上記の結果は文書追加前のHEADに対応する。F・正式規則は変更しない。
