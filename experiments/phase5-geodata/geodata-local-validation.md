# WSLでの一括実データ診断

#412 F3〜F7、#517/#523〜#527。固定3駅経路診断の#527を先に統合する。元データツリーとGitの外に新しい作業ディレクトリを作り、追加候補・事前検査・台帳・B2E/B3E・空間検索・固定経路・意味検索性能を順番に実行する。通信なし。独立した診断が失敗しても残りを実行し、依存先が失敗した事前検査は停止する。成功は報告生成の意味でありF条件達成ではない。各報告のSHAと失敗理由を一覧化する。生DB・ログは原則ローカル保持。

```bash
git switch main
git pull --ff-only
git status --short
mkdir -p "$HOME/keihan-tag-validation"
OUT="$HOME/keihan-tag-validation/run-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/geodata-local-validation.py "$OUT"
```

取得済みデータは既定の$HOME/keihan-tag-geodataに保持する。別の保存先の場合は--rootで絶対パスを指定する。全書き込み処理は事前に停止。固定報告が存在しない場合は失敗理由を確認する。出力先は新規ディレクトリ。再実行は別の名前で行う。回収する報告はvalidation-summary.json、frontier-candidates.json、frontier-preflight.json、station-ledger.json、entrance-variants/entrance-variants-report.json、spatial.stdout.json、routes.json、semantic-benchmark.json（生成済みのもの）。報告に含まれるパス・地物情報の共有範囲を確認する。外部復元は全書き込み停止後にgeodata-backup-inventory.mdの手順で実施。新規診断ツリーも最終固定保存対象として別途記録する。閲覧画面は手動確認。追加取得の承認・通信なし、正式規則変更なし。実データ未実行。
