# Phase 5 — B案原本証拠のDrive保存・別環境復元プローブ

2026-12-17 JST。Refs #392 #606 #612 #613。開発seed100054のreference 2/3チーム各1組（計8試合）のみ。最終評価ではない。#613のNode22.14.0 CI（run 50029400383、job 154222930452）は158テストファイル完了、保存/再開/コピー/独立Python監査成功のログを直接確認済み。ローカルコピーと外部復元は区別する。

## 実行手順（本PR統合・独立レビュー後）

クリーンなWSLチェックアウトで、レビュー済み統合SHAを指定。同じSHA・同じ専用名を3段階で維持。追加課金なし。既存Colab CPU/Driveを使用する。

```bash
SHA=$(git rev-parse HEAD)
NAME=phase5-b-evidence-probe-$(date -u +%Y%m%dT%H%M%SZ)
for STAGE in first resume verify; do
  python3 notebooks/make_phase5_b_evidence_probe.py \
    --commit "$SHA" --name "$NAME" --stage "$STAGE" \
    --out "/tmp/$NAME-$STAGE.ipynb"
done
printf '%s\n' "$SHA" "$NAME"
```

各ノートブックを既存のColab CLIで順に実行（Driveをマウント済みのセッションで `colab exec -s keihan --timeout 600 -f "/tmp/$NAME-first.ipynb"` 等）。段階間は前のランタイムを停止し、新しいランタイムでマウントし直す。別ランタイムであることは操作者が確認・記録する。単一ランタイム内の連続実行を外部復元成功としない。

- first: 2チーム1組の原本をDriveに保存、チェックポイントを記録。
- resume: チェックポイントhashを照合、既存組を再利用して3チーム1組追加、Python監査、5必須ファイルのSHA/サイズ一覧を保存。
- verify: 前段階を停止した別セッションでDriveから新規ローカル一時ディレクトリへ5ファイル復元、全件照合、Node collect、Python独立再集計。保存先の原本/報告を上書きしない。共通preflightは一時的な書込検査を行う。

保存先は MyDrive/keihan-tag-results/$NAME。verifyのJSONとmanifest、records原本・marker、collection、stage1チェックポイントを保持。ロック残存・途中停止時は自動削除しない。実行記録に各段階の別ランタイム確認、固定SHA、manifest SHA、全ファイル照合、正常/異常件数を残す。未達なら原因を調査し、結果を最終評価に流用しない。

ノートブック生成テスト以外の実Colab/Drive実行・外部復元は未実施。最終用分析/実行・B案の正式了承・最終ロック解除は別途。F・固定59駅・正式規則・A/B案・閾値・予約seed変更なし。
