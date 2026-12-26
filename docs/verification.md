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

## Phase 5 開発用64組の復元と一括監査

[#635 の実測](https://github.com/matumasadev02/keihan-tag-lab/pull/635)と同じ原本を確認する手順。生成元は `4442dc92ea72aa4b652e6e135c1b569880beda80`。別の実行では所要時間などが変わるため、同じ設定から再生成したファイルで不足を補えない。少数組の復元試験や #573 の集計用データも混ぜない。

[開発原本の受領手順](../experiments/phase5-design/development-receipt.md)に従い、書き込みを止めた非公開コピーの絶対パスを `EVIDENCE_DIR` に指定する。出力先の親 `REPORT_PARENT` は原本とリポジトリの外にある非公開ディレクトリの絶対パスとする。Linux x64、Node.js v22.14.0、Python 3.11以上、#648 統合後の変更のない監査版を使い、リポジトリ直下から Bash で実行する。

```bash
(
  set -eu
  umask 077
  test "$(node --version)" = v22.14.0
  test "$(uname -sm)" = 'Linux x86_64'
  python3 --version
  audit=$(git rev-parse HEAD)
  changes=$(git status --porcelain)
  test -z "$changes"
  source_commit=4442dc92ea72aa4b652e6e135c1b569880beda80
  expected=5666383a5d8814ffb724bc52f1309c0e7fad63e9d4dc5d172ffac5d667098c5f
  records=$(realpath -e "${EVIDENCE_DIR:?}")
  parent=$(realpath -e "${REPORT_PARENT:?}")
  case "$parent/" in "$records/"*|"$(pwd -P)/"*) exit 1 ;; esac
  out=$(mktemp -d "$parent/h4.XXXXXXXX")
  printf '%s\n' "$audit" "$out"
  python3 experiments/phase5-design/development_receipt.py "$records" \
    --origin-commit "$source_commit" > "$out/receipt.json"
  (cd "$out" && printf '%s  receipt.json\n' "$expected" | sha256sum --check -)
  python3 experiments/phase5-design/audit_development_group.py "$records" \
    --all-development --origin-commit "$source_commit" --audit-commit "$audit" \
    > "$out/pending.json"
  python3 - "$out" "$expected" <<'PY'
import hashlib, json, sys
from pathlib import Path
root = Path(sys.argv[1])
pending = root / "pending.json"
report = json.loads(pending.read_bytes())
receipt = (json.dumps(report["receipt"], allow_nan=False) + "\n").encode()
if hashlib.sha256(receipt).hexdigest() != sys.argv[2]:
    raise SystemExit("receipt mismatch")
if not report.get("coverage", {}).get("original"):
    raise SystemExit("missing original coverage")
pending.rename(root / "audit.json")
PY
)
```

照合するのは受領コマンドの標準出力全体（末尾の改行を含む）。一括監査の出力に含まれる受領記録も同じ形式で照合する。不一致ならファイルの取り違え、出力形式、実行環境の差を調べる。終了値が0で、今回作成したディレクトリに `audit.json` がある場合のみ参照する。原本・監査結果は公開しない。

[再生記録](../research/2026-12-25-phase5-h4-evidence-review.md)との比較では、256試合・640イニング、移動20,218件、発令と達成各504件、通知492件を確認する。`coverage.original` の未検証を再生移動の検証件数で埋めない。違反は検証件数の内数で、対象外理由は試合単位。受領記録の一致はH4完了や最終実行を許可しない。

<a id="phase-5-final-b"></a>
## Phase 5 最終評価B案の原本を再確認する

対象は [#691 の最終評価](../research/2026-12-27-phase5-final-b-results.md)の保存物だけ。開発用64組とは別に扱う。新しい対戦は生成しない。復元にはLinux x64、Node 22.14.0、Python 3.12、生成版 `9a2f858` を読める検査版 `7eec148` を使う。

1. 本人だけが閲覧できることを確認し、作業ツリー外の本人専用の空の場所に分割15件と一覧、照合値、復元手順を取得する。追加一式は別に置く。共有や不一致があれば利用を保留する。
2. [結果文書の照合値](../research/2026-12-27-phase5-final-b-results.md)を基準に分割一覧と結合後の一式を照合する。`archive.sha256` 自体のSHA-256は `48beafe0989adcce30cc4fcb83bbe03ec74ad68a1b3c12979ed85c3f18aba90f`、`RESTORE.txt` は `a3d2b3a8a0aae12d6fed1d73e772e00d18b9c85da0ad3fa83b43b9693438c885` と照合し、同手順の展開までを行う。展開先の絶対パスを KIT とする。出力先 OUT は展開先・作業ツリーの外の本人専用ディレクトリ内にある未使用のファイル名とする。
3. 変更のない検査版のリポジトリ直下で、次の照合を行う。原本に欠損・改変があれば再生成で埋めず、#396・#316 で原因を確認する。

```bash
(
  set -euo pipefail
  set -C
  umask 077
  test "$(git rev-parse HEAD)" = 7eec148265eb95363366e89ef2b474ff77f24f7a
  test -z "$(git status --porcelain)"
  test "$(node -v)" = v22.14.0
  (cd "${KIT:?}" && sha256sum --quiet --check SHA256SUMS)
  python3 -B experiments/phase5-design/final_b_once.py "$(git rev-parse HEAD)" report "$KIT" \
    e799b417a2a5b5c9d287a85b6d1a59f9c2690004c9f9f3986867f6f496f44869 > "${OUT:?}"
  cmp "$OUT" "$KIT/checked.out"
  sha256sum "$OUT"
)
```

再監査報告のSHA-256は `885c2596194bf37c55dcab143fa31b4352df12d1010bd34a27f45928cf0e40fc`。追加一式には設定別の補足計算と復元ログがある。補足計算を行う場合は、`RESTORE.txt` の展開先名 `evidence` を最初から小文字の `kit` に読み替える。追加一式の照合値を確認してから `kit` の親ディレクトリに展開し、同梱の `RECHECK.txt` に従う。
