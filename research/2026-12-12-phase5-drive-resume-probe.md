# Phase 5 Colab保存・再開の実環境確認

Refs #392 #555。既存閉ループの開発2組（2/3チーム各2試合、合計4試合）のみ。予約シードなし。既存の368試合ディレクトリに書き込まない。独立レビュー・統合後、統合SHAを固定する。

WSL/Linuxで生成（同一SHAと今回専用の未使用名を3段階で維持する）:

```bash
SHA=$(git rev-parse HEAD) # 対象のレビュー済み統合SHAと一致すること
NAME=phase5-drive-probe-$(date -u +%Y%m%dT%H%M%SZ)
for stage in first resume verify; do
  python3 notebooks/make_phase5_drive_resume_probe.py --commit "$SHA" --name "$NAME" --stage "$stage" --out "/tmp/$NAME-$stage.ipynb"
done
```

Colab CPUでfirstを実行し、Controlled stopとロック解放を確認。実行中の処理がないことを確認してセッションを停止し、新しいCPUセッションにDriveをマウントしてresumeを実行する。再び停止、新しいセッションでverifyを実行する。ブラウザまたは既存colab CLIを使い、認証を環境側で行う。各段階は順番厳守、同時実行しない。resumeは最初の保存組を再照合、既存run経路で取得しバイト不変を検査、次の組を追加。verifyは別マウントから2組と報告、由来、SHAを照合する。正常終了と正常試合は別に報告。検査結果JSONとSHAを提出する。

これは制御された例外による中断であり、強制停止中の書込・分散排他・Driveサービス全体の同期は保証しない。ロック残存、予期せぬ組・報告の存在、SHA不一致は停止条件。既存ロックやデータの自動削除・上書き復旧なし。実Colab/Drive実行はオーナー側で必要。生成テストのみを追加、実測未実施、正式規則・F・最終評価ロック変更なし。
