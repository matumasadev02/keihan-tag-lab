# Phase 5 — 拡張課題の閉ループと公平性の追加比較

#537の結果を受けた開発専用実験。レーンF・正式規則・既定値・予約最終評価は変更しない。

- 閉ループ: 基準/従来配置、2/3チーム、発令1/600秒、課題窓300/600秒、開発8シード、固定/拡張候補。128対応組256試合。公開枠は1,300,600,900,1200,1500秒で固定。鬼Belief・逃走単純回避・目標難易度500を保持。候補拡張は公開履歴だけから必要条件を検査し最大10候補に絞り、従来の十分性検証を必ず通す。候補選別/検証は各50,000 metric nodes、その他既存の制約を保持。候補選別の予算到達は未発令として記録。発令・達成・証拠は既存の発令/決済経路を通す。
- 公平性: 基準/従来配置、3チーム、8シード、自然順序共通。16組112試合。固定開始駅、循環順/逆、循環順のチーム乱数割当BCA/CAB、循環順の全試合開始位相+120/+240秒を比較。循環割当では各鬼が各開始駅を1回ずつ担当。開始時刻を動かす場合は全体の締切も同じだけ動かすため各イニングの相対時刻は不変。ダイヤそのものは不変。乱数の割当はチーム別行動乱数だけに適用、役割選出・課題生成の乱数は不変。1要因比較であり交互作用は未推定。公平性比較では固定課題候補・開始1秒/600秒窓を維持。
- 合計144組368試合。正常対応の差と両側の指標、課題検証状態、チーム別点、開始駅を保存。最終評価には使わない。検証用CIの実測とColabの本計測は区別する。正常対応率95%未満の層の推論は保留。
- 実行: `node experiments/phase5-design/closed-loop-fairness-batch.mjs plan`、`run DIR GROUP_ID`、`collect DIR`。Node 22.14.0・レビュー済み固定SHA・クリーンな追跡ファイルを要求、組単位で原子保存し同一由来のみ再開。最終用シードは受け付けない。

## Colabの実行

レビュー・マージ後、実際の統合SHAを指定して実行専用ノートブックを生成する。既存ファイルの上書きは拒否する。PowerShellでは `python`、WSLでは `python3` を使用する。

```sh
python3 notebooks/make_phase5_closed_loop_fairness.py --commit REVIEWED_MERGE_SHA --out tmp/phase5_closed_loop_fairness_run.ipynb
colab exec -s keihan --timeout 600 -f tmp/phase5_closed_loop_fairness_run.ipynb
```

出力先は `phase5-closed-loop-fairness-v1/records` と `reports`。CPU既定2並列、10秒ごとの進捗、組単位の再開。ノートブックは4.5形式・固定セルID、実験SHAを生成時に必須指定。新規セッションの場合は `colab new -s keihan` と `colab drivemount -s keihan` を先に実施する。
