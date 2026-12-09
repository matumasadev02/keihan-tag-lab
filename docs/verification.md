# ローカル実行と独立レビュー

## 準備
Linux または WSL2、Node.js 22、Git、Bash 4.4以降、GNU coreutils（mktemp、sort、tee）。macOS標準のBash 3.2・BSDコマンドやWindowsのPowerShellではそのまま実行できない。リポジトリの取得済み作業ディレクトリで実行する。以下は実行手順であり、この文書の追加だけでユーザーのPCに環境を設定したことにはならない。

```sh
git fetch origin
git switch main
git pull --ff-only
git status --short
git rev-parse HEAD
node --version
```

未コミット変更を消さない。既存PRや作業ブランチと重複しないことを確認してから別worktreeを使う。

```sh
git worktree add ../keihan-engine -b experiment/phase4-board-loop origin/main
git worktree add ../keihan-compute -b experiment/phase4-parallel-resume origin/main
git worktree add --detach ../keihan-review origin/main
```

名前は例。すでに存在するブランチやパスは再利用・上書きせず確認する。レビューは対象PRの最新SHAを取得して別worktreeでチェックアウトする。

## 検証
CI相当の軽量回帰、通常テスト、日本語表現検査をログ付きで実行する。既定の比較元は取得済みの origin/main。別のPR基準を使う場合は引数に対象の参照名またはSHAを渡す。

```sh
bash scripts/verify-phase4-local.sh
# 比較元を明示する例
bash scripts/verify-phase4-local.sh origin/main
```

スクリプトはNode版、Git SHA、作業ツリーの変更有無、各コマンド、終了コードを記録する。ログは既定でOSの一時ディレクトリに作成し、リポジトリへ内部ログを入れない。実行前後でSHAと変更状態を確認する。変更がある作業ツリーの成功をコミット済みHEADの成功と扱わない。日本語表現検査は比較元との共通祖先から作業ツリーまでの差分（未追跡のMarkdownを含む）を調べる。CIはコミット済み差分を対象とするため、厳密な照合では作業ツリーを変更のない状態にする。

個別実行:
```sh
node scripts/validate-graph.mjs
node --test tests/*.test.mjs
node scripts/check-japanese-terms.mjs --base origin/main
node engine/phase4-baseline/step2-cross-lane.test.mjs
node engine/phase4-baseline/fixture-checkpoint.test.mjs
node engine/phase4-baseline/fixture-parallel.test.mjs
node engine/phase4-baseline/board-actions.test.mjs
```

対象PRの独立レビューにはSHA、実行コマンド、Node版、終了コード、確認できた件数、必須指摘、未実施項目を記す。最新mainでの統合回帰も別記録。実行失敗・通常保留・例外を区別する。CIが必要な場合は省略しない。59駅の本対戦や性能計測は接続後に別途実施。ログや設定に認証情報を入れない。