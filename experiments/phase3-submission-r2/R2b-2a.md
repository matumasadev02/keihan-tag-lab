# Phase 3 R2b-2a — D020確定台帳から回数予算への研究投影

未採用研究。main `2f6d623c9ecf1e205da6dab62711b8b090b05d8a`（#206、#205マージ済み）基準。[#21](https://github.com/matumasadev02/keihan-tag-lab/issues/21)、[#206独立レビュー](https://github.com/matumasadev02/keihan-tag-lab/pull/206#pullrequestreview-6235750026)。D012/D017/D020/D021を維持し、正式ルール、裁定器、資源、勝利点、実通信を変更しない。

## 接続契約と再現手順

`node experiments/phase3-submission-r2/d020-budget-projection.mjs`。実際の [D020裁定器](../../engine/adjudication/adjudicate.mjs) の settleWithBC/emptyLedger/correct を使用。fixtureは認証・証拠検証済み等と仮定した合成入力であり、実地で証拠が得られると仮定しない。

- 正常確定 (`kind=settled`) の台帳から指定matchの世代終了記録を読み取る。保留・review-required・例外は投影不能とする。この出力は予算の更新命令ではなく、各呼出しで再計算する研究用スナップショット。blocked時の空集合を残高ゼロ・過去台帳の取消しと解釈しない。
- `challengeLength` プロパティの存在を現行裁定器で提示済みの代理とする（現行実装では提示時に設定）。提示履歴を公開仕様として採用するものではない。終了記録と同一世代のeffectについて、status/t/cause/attribution一致・ID一意・appliedEffectsへの存在を確認。
- 終了理由/原因/帰責をそのまま保存する。明示拒否と提示期限切れ（offer-expired）を区別。未提示はno-offer、提示後の非帰責無効/中断はrelease、帰責undeterminedはhold。D020は通常の拒否/達成/失敗等にもundeterminedを返すため、現行の帰責出力のみで回数制約のオンライン確定消費は実現できない。別の信頼できる帰責判定又は帰責を必要とする/しない制約の設計を別途比較する。holdは比較上の保守的分類で、プレイヤーの競技継続/安全離脱を止める指令ではない。
- P2：expiredについてplayer/non-player/undeterminedを分ける。playerのconsume/release、non-playerのconsume/release/holdを独立変数として比較する（non-player消費は反例比較用で推奨しない）。未確定は常にhold。実際の通常cap・確保・親終了のfixtureでは帰責はundeterminedであり、non-player expiredの組合せは分類関数への合成入力のみ。非帰責無効/中断の原則免責を変えない。
- P3：同一tickの中断と再要求を実裁定器で検証。低seqは拒否、高seqと次tickは許可される。これは裁定器の既存動作であり、オンライン予算受付の許可を意味しない。個別sub-interrupt（cause=safety）とイニングの緊急停止（config.stop.kind=safety）を分ける。後者は例外/自動効果なしで、競技全体の再開条件は未採用。
- 再送によるsettle重複ではemittedが空、台帳スナップショットの分類も不変。correct()の訂正候補が存在するイニングの全記録をcorrection-holdとする。これは比較の表示保留で、既適用効果を消すものではない。承認済み訂正の差分適用はエンジン未実装で、このPRでは実装しない。

## 結果

作成時にGitHubから取得した基準裁定器のソース（export宣言のみ除去して同一JS実行環境で評価）と実験関数を実行し、36グループすべて成功。リポジトリ上のNode CLI実行そのものは未実施。独立レビューで上記CLIを再現する。

| 群 | 件数 | 内容 |
|---|---:|---|
| 終了状態・境界 | 10 | 生成無効、拒否、期限切れ、放棄、達成、自然失敗、cap前/同tick、確保、親終了 |
| 同tick/次tick | 3 | 低seq拒否、高seq許可、次tick許可 |
| 安全・未確定 | 3 | 緊急停止、watermark、未確定要求 |
| 台帳 | 2 | 再送による重複確定、訂正候補保留 |
| 帰責×失効処理（合成分類） | 18 | 3帰責×2player方針×3non-player方針 |

実裁定器を使用した18群と合成分類関数18群を区別。実証拠、DB、通信、対戦、公平性、情報漏洩、CIは未検証。既存R2b-1モデルと本投影の全面的な等価性は主張しない。

## 次段 R2b-2b

実裁定器はイニング終端で確定台帳を生成するため、これをイニング途中のオンライン回数予算へそのまま利用できない。競技内の暫定予約・信頼済み局所終了・確定待ちを分離する契約、帰責不明時の再要求可用性、同tickの受付と回数消費、承認訂正の差分（原結果・監査履歴保存）、役割移行時の実時計予約と回復予算による後続成果差を研究する。公開投影は#22との接続、確率的達成・最適方策は後続。採用・具体値・Issue完了は別合意。
