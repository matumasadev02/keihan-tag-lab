# Phase 4 終了判定の準備記録（判定前）

2026-12-11 JST、基準main `8b1b23e053fe7df64a539514ed96dbfc3cd73a78`（#383/#385/#386マージ後）。#312、#40、#53、#313、#314、#316、#227の既存条件を維持する。#374/#376/#386の点検記録を更新するための判定準備であり、終了了承・引継ぎ了承・正式設定採用ではない。全条件の完了欄は変更しない。

## 判定に必要な証拠

| 条件 | 既存の限定証拠 | 最終判定に必要な確認 |
|---|---|---|
| G1 | #376/#386 36判断・版・単位 | #382/#383の追加版を反映し、正式値と研究値を再照合 |
| G2 | #341/#363/#365/#378/#382/#383 | 最終mainの通常・保留・停止・準備不足の再現 |
| G3 | #329/#332/#343/#345/#357/#369 | 最終mainの合法乗降・乗換・徒歩・待機・停止回帰 |
| G4 | #308/#361/#362/#377/#379/#383（統合HEAD 10453dd） | 達成/保留通知と失敗確定/許可属性の既存小盤面証拠を区別し、欠測・受信順・重複・遅着・秘匿の統合範囲を確認 |
| G5 | #363〜#365/#381/#382/#383 | 通常監査0課金・二重記録防止と4駅の枠解放/免責/承認待ち訂正を最終回帰。承認後訂正・B+C自動確定は無効 |
| G6 | #354/#362/#379/#384 | 追跡は通常対戦に接続済み。逃走は合成公開入力で9検査のみ。下記の受入判断・2/3チームの許可入力回帰 |
| G7 | #355〜#360/#369/#371〜#373/#375/#377/#379 | 保存・再現確認。競技駅/停車点/徒歩を別条件で扱い原典精度を主張しない |
| G8 | #350の100試合、#385の手順 | 1,000試合×3方式、30+70再開、時間・CPU・メモリ・ハッシュ・失敗・独立確認。未実測 |
| G9 | #372/#373/#375/#377〜#381 | 下記の残件と不確実性、再現ログ・分母・除外理由の照合 |
| G10 | #367の過去main全体回帰、#386引継ぎ点検 | 最終main固定SHA、全体回帰・関連実験・保存・独立レビュー、未達の扱いとオーナーの明示的了承 |

#383は新HEADの通知テストと移動監査テストを独立実行し両方成功、CI 2件成功。#385は自己点検3件とCI 2件成功だが実測していない。#386は文書3ファイルの独立照合と日本語表現検査成功。最終mainでこれらの実行を済ませたとは扱わない。

## 残件の受入案（未承認）

| 追跡先 | 推奨する扱い | 制約と再開条件 |
|---|---|---|
| #313 G6 | D024を維持。鬼P03は通常対戦、逃走P03は#384の合成入力限定、観測なしの逃走P02を対照。追加の2/3チーム許可入力・欠測・秘密状態差を確認したうえで、この限定範囲で受け入れるか判断 | 鬼位置の新規公開は採用しない。通常対戦の逃走P03を必須とするなら、現行で許可される観測源を明示し接続・回帰する。許可されない観測を使わない |
| #40 G9/H02 | D027無ポイントの基礎対戦、移動・停滞・ミッション・公開・施設・安全の限定比較と#380の経路感度を基礎結果として保存。残る下車課題/公開負担/資源分割の対戦比較は継続課題として明記 | 現行の#40完了条件を満たしたとはしない。引き継ぐ場合は明示了承が必要。同一盤面/時刻/候補/シードで各軸だけを変え、#297/#304の価格単位・分割・丸め・再送・免責を検証。基礎移動・安全離脱を残高で制限しない。有料化・報酬の採用は別判断 |
| #53 G4/G5 | 小盤面の受信/枠解放/免責/承認待ち訂正の証拠と59駅の通知/得点/監査を区別して最終回帰 | 59駅の動的サブや実通信は未接続。失敗確定と許可属性のオンライン生成、通知欠落からの推測、承認後訂正は未確認。#22/#299/#41と接続し、既存G4/G5必須範囲は縮めない |
| #227 E | 原典照合をOpenで明示的に引き継ぐ案。合成研究を止めない | 京阪は過去12方向24代表便の画像照合実績と現在の4原本の再取得/版/SHA不足を区別。JR8系統・阪急嵐山/6系統の全方向代表便、時分/待避、利用条件を確認。#366/#368/#369/#371の感度研究は原典の代替ではない。同一版・原本SHA・ページ/列・各方向2便または具体的不足理由を記録し、必要な修正と独立レビューを経る。実時刻を必要とする採用/運用の前に解消。明示的な引継ぎ了承が必要 |

G6/G9を限定範囲で終了扱いにするかはオーナーの判断事項。G4/G5についても必須の回帰不足があれば修正を先行し、基本方式の曖昧さや重大反例を単なる引継ぎで解消しない。#313/#40/#53/#227を閉じない。いずれの案も未承認。

## 固定SHAの実行と保管

この作成環境のNode.jsは22.16.0だが、GitHubの直接取得はDNS失敗（git ls-remote）。全体の作業ツリーがないため本実行未実施。GitHub連携で文書と関連ファイルを確認した。既存Node22の成功記録は旧SHA 85df459、独立レビューのNode18は最終mainの全体回帰の代わりではない。

ネットワーク利用可能なLinux/WSL2、Node22、既存取得済みの変更のない別worktreeで、統合が完了したmainのSHAを固定する。以下は実行手順であり結果ではない。リポジトリ外の永続保管先を使う。容量を確認し、既存ログや作業を上書きしない。途中失敗時はそのログを保持し、失敗を成功と扱わない。

```sh
set -euo pipefail
test -z "$(git status --porcelain)"
head=$(git rev-parse HEAD)
test "$(node -p 'process.versions.node.split(".")[0]')" = 22
out="$HOME/keihan-phase4-evidence/$head-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$(dirname "$out")"
mkdir "$out"
df -h "$out"
export TMPDIR="$out"
{
  git rev-parse HEAD
  git status --porcelain
  node --version
  uname -a
  nproc
} > "$out/environment.txt"
bash scripts/verify-phase4-local.sh 85df4596a495b69135a6c0b5efa65c477cf07b61 > "$out/full-regression.txt" 2>&1
node experiments/phase4-baseline/board-match/benchmark-1000.mjs --self-test > "$out/benchmark-self-test.json"
node experiments/phase4-baseline/board-match/benchmark-1000.mjs "$out/benchmark" > "$out/benchmark-report.json" 2> "$out/benchmark-stderr.txt"
node experiments/hankyu-periodic-time-sensitivity/run.mjs > "$out/periodic-time.json"
node experiments/hankyu-time-match-pilot/run.mjs > "$out/hankyu-match.json"
node experiments/hankyu-time-match-pilot/movement-metrics.mjs "$out/hankyu-match.json" > "$out/movement.json"
node experiments/hankyu-time-match-pilot/stagnation-metrics.mjs "$out/hankyu-match.json" > "$out/stagnation.json"
node experiments/phase4-baseline/mission-metrics/run.mjs --candidates > "$out/mission-candidates.json"
node experiments/phase4-baseline/mission-metrics/run.mjs > "$out/mission.json"
node experiments/phase4-baseline/board-match/paired-region-missing.mjs > "$out/region-late.json"
node experiments/phase4-baseline/board-match/paired-region-missing.mjs --early > "$out/region-early.json"
node experiments/phase4-baseline/board-match/paired-safety-facility.mjs > "$out/safety-facility.json"
node experiments/phase4-resource-route-choice/run.mjs > "$out/resource-route.json"
test "$(git rev-parse HEAD)" = "$head"
test -z "$(git status --porcelain)"
(cd "$out" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS && sha256sum -c SHA256SUMS)
```

上記は追加実験の主要実行例。#355〜#360等の比較証拠の再現必要範囲を独立レビューで確認し、必要なものを追加する。旧HEADの出力ハッシュを新HEADと同一と要求しない。#371/#373の過去生ログが失われていれば固定の旧HEADと当時の実行環境で再現するか、最終mainで再実行した出力を版の違う新証拠とする。新しい監査フィールド等により全JSON差が生じるので、旧結果とは共通指標・固定設定・分母を照合し、差があれば説明する。保存先の実在、アクセス可否、ファイルサイズ、SHAを確認するまで永続保存済みと扱わない。実測の失敗率、通常保留、例外を分けて報告する。

## 終了判定時に埋める項目

- 最終main SHA、実行日時、Node版、環境、変更なし、回帰終了コード、通常テスト件数、Phase 4ファイル件数。
- #385の実測結果（各方式・分割、CPU/RSS、再開30/70、結果照合、失敗）、関連実験の結果と保存先・SHA。
- G1〜G9ごとの証拠と判定、未達・制約・追跡先。#227の明示引継ぎ了承、G6/G9の範囲判断、オーナー終了了承。
- 最終対象SHAの独立レビュー。すべての必須指摘を解消し、必要なCI成功とマージ反映を確認する。正式な終了チェック欄はその後に更新する。

この文書の作成時は参照先と実行手順の静的確認のみ。回帰・本計測・永続保管・独立レビューは未実施。終了判定は保留。
