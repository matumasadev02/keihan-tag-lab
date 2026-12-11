# Phase 5 — 予測上限の完全比較・Colab実行順序

#392/#495/#499/#503。4試合の自動回帰（旧HEAD 639c96b、[実測ログ](https://github.com/matumasadev02/keihan-tag-lab/actions/runs/48805778110/job/150055777948)）は2チーム・開発シード100056。全条件2発令2達成3600秒・確保0。従来上限10000は2回の上限到達、54486展開。集約あり10000/20000/50000はすべて0回、34771展開。処理時間6.55/6.21/6.07/6.14秒。単回順次計測であり独立した最大メモリではない。集約あり10000を暫定候補とするが、3チームを含む16試合が未取得のため採用・開発設定固定は行わない。

完全比較は独立した子プロセスで1試合ずつ実行し、コミット・Node22.14.0・設定ハッシュを記録したJSONを永続保存する。同一プロセスの過去試合の最大RSSを引き継がない。各試合は5分の上限、失敗時に停止し既存結果から再開する。全16試合で正常、両チーム数の予測上限到達率5%以下、従来に対する達成・生存・確保合計の悪化なしを暫定候補選択の条件とする。最低上限を選ぶ。候補なしの場合は判断保留。少数シードであり正式採用ではない。予測呼び出しを必要とする判断のみを分母とし、公開なし・単一候補は除外。

ColabでDriveをマウントし、統合済みレビュー対象SHAをcheckoutしてから実行する。まず事前検査を実行する。以下はシェルの例。固定SHAは実際の値に置換する。

```sh
export EXPECTED_COMMIT=REVIEWED_40_CHARACTER_SHA
export OUT=/content/drive/MyDrive/keihan-tag-results/phase5-budget-v1
bash experiments/phase5-design/colab-balance-preflight.sh
NODE=/content/keihan-node-v22.14.0-linux-x64/bin/node
"$NODE" experiments/phase5-design/prediction-budget-batch.mjs run "$OUT" > /tmp/prediction-budget-summary.json
```

途中で中断した場合は同じSHA・同じ出力先で再実行する。完全比較のJSONを確認後、予測設定をbalance-batch.mjsのprotocol.predictionOptionsに記録する独立レビュー済みPRを作成する。256試合はこの設定を固定した新コミット・新出力先で開始する。現行の空設定のまま開始しない。最終評価はロックのまま。Colabの起動・Drive接続・全16試合・256試合実行は未実施。F・正式規則変更なし。
