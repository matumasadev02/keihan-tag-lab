# Phase 5 — 開発用予測設定の選定

#392/#495/#499/#505/#506。利用者提供の16試合集計 summary.json を確認。入力ファイルSHA256 `3a7d1855550d8615f806303f525176f9207dc8eef8ae7904cd16a17bce11c8bb`。実行元 `7fa622e7f24f978f4e43be719d84f2d850da3a85`、Node v22.14.0、linux/x64、比較設定ハッシュ `a2fb45ed4f31304b8a34609c4532b87ef5a788b4e20598127c4cbbb4bdfc1f64`。全16試合完了、各設定・各チーム数2試合正常。個別16件の元JSONは未提供のため、集計値の整合確認であり生ログからの独立再集計ではない。

| 設定 | チーム数 | 上限到達/予測判断 | 発令/達成 | 生存秒 | 確保 | 合計実行秒 | 展開数 | 最大RSS KiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 従来10000 | 2 | 3/17 | 4/4 | 7200 | 0 | 34.985 | 101639 | 244856 |
| 従来10000 | 3 | 24/26 | 6/6 | 10800 | 0 | 83.670 | 222170 | 253936 |
| 集約10000 | 2 | 0/20 | 4/4 | 7200 | 0 | 34.470 | 69542 | 246652 |
| 集約10000 | 3 | 15/27 | 6/6 | 10800 | 0 | 111.698 | 262718 | 262328 |
| 集約20000 | 2 | 0/20 | 4/4 | 7200 | 0 | 34.981 | 69542 | 252976 |
| 集約20000 | 3 | 0/46 | 6/6 | 10800 | 0 | 227.335 | 633800 | 252616 |
| 集約50000 | 2 | 0/20 | 4/4 | 7200 | 0 | 35.048 | 69542 | 247740 |
| 集約50000 | 3 | 0/46 | 6/6 | 10800 | 0 | 231.562 | 633800 | 261596 |

既定選定条件（両層正常・上限到達率5%以下・達成/生存/確保の悪化なし）を満たす最低上限は20,000。集計内の provisionalCandidate=aggregate-20000 と一致。10,000は3チームで55.56%に達する。50,000は展開数・成績同一。20,000の合計実行262.316秒は従来118.655秒の約2.21倍。予測打切りが減り、実行される判断数も異なるため、この時間差を単純なアルゴリズム効率の比較とは解釈しない。全条件で確保0かつ達成10/10のため優越性は示されていない。

開発用 balance-batch の predictionOptions を aggregatePredictionContext=true / maxPredictionStates=20000 に固定する。全4方策に同じ予測設定を渡し、鬼の予測条件も共通化する。十分性の上限・候補・シード・比較方法は変更しない。設定ハッシュは変更されるので新しい出力先を用いる。最終評価ロック維持。正式採用ではない。

独立レビューとCI成功後にマージし、そのコミットを固定してColabで開発64組256試合を実行する。例（固定SHAを実際のマージコミットに置換）:

```sh
export EXPECTED_COMMIT=REVIEWED_40_CHARACTER_SHA
export OUT=/content/drive/MyDrive/keihan-tag-results/phase5-development-aggregate20000-v1
git checkout --detach "$EXPECTED_COMMIT"
bash experiments/phase5-design/colab-balance-preflight.sh
SHARDS=8 INDEX=0 bash experiments/phase5-design/colab-balance-preflight.sh run
```

INDEX 0〜7を重複なく実行する。集計ファイルは組ファイルと別のディレクトリに置く。

```sh
NODE=/content/keihan-node-v22.14.0-linux-x64/bin/node
"$NODE" experiments/phase5-design/balance-batch.mjs collect "$OUT" > /tmp/development-collection.json
"$NODE" experiments/phase5-design/balance-statistics.mjs collection /tmp/development-collection.json > /tmp/development-statistics.json
```

開発256試合は未実施。最終評価・F・正式規則変更なし。
