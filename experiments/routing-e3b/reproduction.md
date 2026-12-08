# E3b reproduction harness (#38; unadopted)

基準main `bf3583c83990aa4f4c341abf86e74cb91a941658` の経路入力・実行コード11ファイルのGit blob SHAを固定する。過去の7保存ファイルから19条件を読み取り、同じ有限便モデルを別Nodeプロセスで1条件ずつ実行する。入力更新は別実験として扱い、保存値を自動更新しない。

```sh
node experiments/routing-e3b/reproduce.mjs --list
node experiments/routing-e3b/reproduce.mjs initial/L/0
node experiments/routing-e3b/reproduce.mjs
```

全19条件で65018順序ペアを再計算する。各条件について運行位相、設定、保存されたM0/M2集計、便数、保存されている場合は徒歩辺数、全ペアの一意性、M2>=M0を照合。不一致・実行失敗・タイムアウトでは非ゼロ終了する。標準出力の最終JSONとstderrの条件別記録を保存できる。各子プロセスは最大10分、逐次実行とし追加Actions予算は要求しない。

generationMs/searchMsは既存run.mjsの区分。RSSは検索終了直後のスナップショットで最大RSSではない。Node版・OS・アーキテクチャと一緒に記録し、他環境の時間と同等とはみなさない。1回測定は統計的ベンチマークではない。再現は保存集計の一致を検証するもので、別アルゴリズムによる全59駅の正当性証明ではない。

再現・計測手順の初回実装はPR #122。全条件の独立Node再現結果は下記の完了記録を参照。#38はOpen維持。

## 独立Node再現の完了記録（2026-12-08 JST）

PR #122・#135・#137・#141・#148・#154・#155 の独立レビューにより、固定入力の全19条件（基準11、運行感度3、徒歩感度5）、65018順序ペアの保存集計再現を確認。各条件3422ペア。全レビューがマージブロッカーなし、対象head一致、関連PRマージ済み。計測値は独立レビュー本文に記録された検索時間・終了時RSSを転記したもの（最大RSSではない）。初回Lの環境はNode v18.20.4/linux/x64、他レビューの環境は本文に明示されないため同一環境と仮定しない。下表は単発実行記録であり、統計的ベンチマークではない。

| 条件ID | 根拠PR | searchMs | rssBytes |
|---|---|---:|---:|
| `initial/L/0` | [#122](https://github.com/matumasadev02/keihan-tag-lab/pull/122) | 45103.65 | 141651968 |
| `initial/RH/1` | [#135](https://github.com/matumasadev02/keihan-tag-lab/pull/135) | 48874.72 | 136933376 |
| `initial/RHK/2` | [#137](https://github.com/matumasadev02/keihan-tag-lab/pull/137) | 48758.10 | 128442368 |
| `batch2/R/0` | [#137](https://github.com/matumasadev02/keihan-tag-lab/pull/137) | 42471.25 | 138391552 |
| `batch2/H/1` | [#141](https://github.com/matumasadev02/keihan-tag-lab/pull/141) | 49638.90 | 130695168 |
| `batch2/RHY/2` | [#141](https://github.com/matumasadev02/keihan-tag-lab/pull/141) | 54131.29 | 134856704 |
| `batch3/RHT/0` | [#141](https://github.com/matumasadev02/keihan-tag-lab/pull/141) | 53701.78 | 138223616 |
| `batch3/RHYT/1` | [#148](https://github.com/matumasadev02/keihan-tag-lab/pull/148) | 50334.49 | 138063872 |
| `batch3/RHKYT/2` | [#148](https://github.com/matumasadev02/keihan-tag-lab/pull/148) | 51457.97 | 137273344 |
| `batch4/ALL/0` | [#148](https://github.com/matumasadev02/keihan-tag-lab/pull/148) | 115939.07 | 142716928 |
| `batch4/ALLYT/1` | [#148](https://github.com/matumasadev02/keihan-tag-lab/pull/148) | 124769.17 | 142032896 |
| `sensitivity/seed/0` | [#154](https://github.com/matumasadev02/keihan-tag-lab/pull/154) | 49181.86 | 136650752 |
| `sensitivity/cold/1` | [#154](https://github.com/matumasadev02/keihan-tag-lab/pull/154) | 48690.31 | 142430208 |
| `sensitivity/buffer/2` | [#154](https://github.com/matumasadev02/keihan-tag-lab/pull/154) | 47943.00 | 136335360 |
| `walk-controls/ALLY/0` | [#155](https://github.com/matumasadev02/keihan-tag-lab/pull/155) | 111290.34 | 151203840 |
| `walk-controls/ALLT/1` | [#155](https://github.com/matumasadev02/keihan-tag-lab/pull/155) | 112679.74 | 140664832 |
| `walk-controls/RHYT/2` | [#155](https://github.com/matumasadev02/keihan-tag-lab/pull/155) | 49089.28 | 134246400 |
| `walk-limits/RHYT/0` | [#155](https://github.com/matumasadev02/keihan-tag-lab/pull/155) | 64318.03 | 137850880 |
| `walk-limits/ALLYT/1` | [#155](https://github.com/matumasadev02/keihan-tag-lab/pull/155) | 150537.58 | 152023040 |

検索時間の記録範囲 42471.25–150537.58 ms、終了時RSS 128442368–152023040 bytes。異なる実行の検索時間の算術和は 1318910.53 ms（全件一括実行の実測時間ではない）。独立再現は保存済み集計・位相・設定・便数・保存されている徒歩辺数等と一致したことを意味し、過去に保存されていない全ペア個別所要時間の照合や別アルゴリズムによる正当性証明ではない。実ダイヤ・実地安全・正式費用規則の採用も意味しない。

E3b再現・単発性能記録の項目は完了。#38全体は代替経路の残46起点、必要に応じた追加条件と収束判断が残るためOpen維持。#39の資料・座標検証は別。正式ルール・データ・保存基準値は変更しない。
