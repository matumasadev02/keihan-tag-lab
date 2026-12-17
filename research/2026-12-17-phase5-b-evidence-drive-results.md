# Phase 5 — B案原本証拠の外部復元結果

2026-12-17 JST。Refs #392 #606 #609 #612 #613 #614 #615。開発専用の外部保存・復元検証であり、B案の正式採用・最終評価ではない。

## 実行元と証拠

- 固定commit: `42f15cee23fb4801989336f8303b4f0ad29ecda0` (#614統合)
- B計画hash: `1e0b4c530b17d6e77221e22dbdf10af193273c07836b9c926f3b06e49dc53e76`。共通preflightのbalance計画hashとは別。
- Node v22.14.0 / Linux x64、開発seed 100054、reference、2/3チーム×4条件。
- オーナー提出ノートブック: phase5-b-evidence-probe-20261217T115535Z-verify_output.ipynb、36,939 bytes、SHA256 `e43323048c7e35cd098a6fb2413c3e6ac1a6a1dc43bae22484831d8bb273daf4`。エラー出力なし、verifyのJSONを確認。
- 非公開Drive保存先: MyDrive/keihan-tag-results/phase5-b-evidence-probe-20261217T115535Z。Driveメタデータを別途直接取得し、下記5必須ファイルおよびmanifest自身のSHA256・サイズが提出結果と全件一致することを確認。ファイル原本の内容を当方でダウンロードして再実行したわけではない。

| 相対パス | bytes | SHA256 |
|---|---:|---|
| records/DEVELOPMENT-EVIDENCE.marker | 241 | 55507d59ebb6922a5883ed6a87c3fee3584330652e7a350bab4aab92cfb8c0c2 |
| reports/evidence-probe-stage1.json | 358 | e3c74e5a74e34798432520fc8056a5e574fe1eba6732cf874a84bb7b19ad7f40 |
| reports/evidence-collection.json | 12007 | c179cd856413c8bc495a8a0730ff95d2d3401af398b7a23ec8f8e380cdbde16a |
| records/development-reference-2-100054.json | 1734999 | 00c756616b4d5d9ee78d27a9aa55f90516cade08e66a56bae15dc1c0019b364b |
| records/development-reference-3-100054.json | 1866590 | ea4bf79edbef9d1ad5111ac7ece7839d88c9d13c901d3cb2f00ab2a46c96a572 |
| reports/evidence-probe-manifest.json | 950 | 13de5b629851334aabbbb3fe943763e7aed51049c59b85acb3a82bc54f9e6450 |

## 結果

提出verify出力は復元5/5（計3,614,195 bytes、manifest除く）、Node collect一致、Python独立再集計2組8試合すべて正常、20イニング相当。計画全64組に対するmissing 62は今回のプローブ対象外。全8試合の発令割合・達成割合は1。2チーム4試合および3チーム固定2試合はL/T=1・確保0・鬼点0。3チーム拡張2試合は各L/T=0.9694444444444444、確保1、鬼点1.4666666666666666。計確保2。単一seedであり優越性の証明ではない。

| Belief条件 | 判断 | 予測必要 | 予算上限到達 |
|---|---:|---:|---:|
| 2チーム固定 | 20 | 18 | 0 |
| 2チーム拡張 | 20 | 18 | 0 |
| 3チーム固定 | 69 | 63 | 0 |
| 3チーム拡張 | 66 | 62 | 0 |
| 合計 | 175 | 161 | 0 |

記録済み許可行動との一致チェック358件。合法性・安全・秘匿・原本の真正性を独立証明したわけではない。firstの保存成功をオーナーが報告、verifyの復元・再集計を確認。各段階のランタイム停止・再マウントそのものを独立に観測したわけではなく、ノートブックのlimitationsどおりオーナー確認事項とする。

## 判断案

開発規模の外部保存/復元証拠を追加。最終評価全1,024組の原本復元は未実施。#615合成統計ゲートの独立レビューを経て、最終用実行・分析契約とH2/H4残件、B案の正式了承、最終実行の別承認を整理する。F・正式規則・固定59駅・既存A/B案・採否基準・予約seed・最終ロックは変更しない。finalLocked=true、authorization=false。
