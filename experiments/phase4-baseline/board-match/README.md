# 59駅合成盤面のP01対戦

[#314](https://github.com/matumasadev02/keihan-tag-lab/issues/314) の最初の59駅接続。以下の時刻・開始配置・確保条件は研究用の設定。正式なルールは [docs/rules.md](../../../docs/rules.md) を参照。

リポジトリのルートから Node.js 22 で実行する。引数はチーム数、対戦シード、合成遭遇の分類（`verified`、`denied`、`unknown`）。次の例では各イニングが時間上限で終了する。

```sh
node experiments/phase4-baseline/board-match/run.mjs 3 42 denied > board-match.json
node experiments/phase4-baseline/board-match/board-match.test.mjs
```

- 時計は共通ダイヤの起点からの整数秒。ダイヤの範囲は0〜23,400秒、ダイヤ用シードは `20261202`。各イニングで準備300秒、競技上限1,800秒、受信待ち30秒、確定待ち20秒を予約する。全体の期限は6,460秒。早く確保しても予約した時間を保持する。待機は最大60秒で、次の出発か上限が先ならそこで終わる。
- 既定の競技駅は59駅すべて。逃走者はJR高槻、鬼はJR京都、3チーム時の2組目の鬼はJR大阪から始める。各イニングの準備確認は合成入力。追加ペア・追加巡は実行しない。
- 確保申告を生成できる場所は、上記3駅に置いた合成の許可施設に限る。両者の駅滞在が重なった時点で、設定した遭遇分類、場所の一致、誤差、通信状態を既存の証拠分類に渡す。受信は発生の1秒後。時間上限と安全停止、到着、受信、接触、次の行動の順序は既存の小盤面対戦に従う。
- ミッションと移動ポイントを使わず、3チームの基礎得点は研究用の `K=8`、`Q=16`。保留・安全停止・準備不足では通常順位を確定しない。

標準出力はJSON 1行。ダイヤのシードと位相、入力ファイルのハッシュ、競技駅・施設・開始配置、時計、対戦条件、絶対時刻の移動と申告、確定記録と順位を含む。移動と申告の記録は実験の確認用。方策には各チームに許された情報だけを渡す。比較実験からは `createBoardMatch` を呼び、競技駅の範囲を変えて同じダイヤで対戦できる。

P01の固定シード10試合の再現確認と直列実行の計測は[10試合実行記録](smoke-10.md)を参照。P02/P04/P03の59駅接続、#40の比較結果、59駅の途中保存・再開と100試合での計測は後続。

## 複数試合の実行

`run-batch.mjs` の引数はワーカー数（0〜8）とチーム数ごとのシード数（1〜50）。0は親プロセスでの直列実行。1以上では各ワーカーが同じ合成ダイヤを一度準備し、割り当てられた試合に使う。シードは0から順に使い、合成遭遇の分類は10試合実行記録と同じ5試合分の並びを繰り返す。

```sh
node experiments/phase4-baseline/board-match/run-batch.mjs 0 5 > serial.json
node experiments/phase4-baseline/board-match/run-batch.mjs 1 5 > worker-1.json
node experiments/phase4-baseline/board-match/run-batch.mjs 3 5 > worker-3.json
cmp serial.json worker-1.json
cmp serial.json worker-3.json
```

JSONの配列は入力順で、各行に試合の通し番号と結果を含む。試合の実行失敗は `execution-failed`、ワーカーの異常終了で結果を受け取れなかった試合は `worker-failed` として記録する。いずれかがあればコマンドの終了コードは1。試合の保留や例外終了は `result` に含める。
