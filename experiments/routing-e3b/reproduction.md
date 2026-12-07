# E3b reproduction harness (#38; unadopted)

基準main `bf3583c83990aa4f4c341abf86e74cb91a941658` の経路入力・実行コード11ファイルのGit blob SHAを固定する。過去の7保存ファイルから19条件を読み取り、同じ有限便モデルを別Nodeプロセスで1条件ずつ実行する。入力更新は別実験として扱い、保存値を自動更新しない。

```sh
node experiments/routing-e3b/reproduce.mjs --list
node experiments/routing-e3b/reproduce.mjs initial/L/0
node experiments/routing-e3b/reproduce.mjs
```

全19条件で65018順序ペアを再計算する。各条件について運行位相、設定、保存されたM0/M2集計、便数、保存されている場合は徒歩辺数、全ペアの一意性、M2>=M0を照合。不一致・実行失敗・タイムアウトでは非ゼロ終了する。標準出力の最終JSONとstderrの条件別記録を保存できる。各子プロセスは最大10分、逐次実行とし追加Actions予算は要求しない。

generationMs/searchMsは既存run.mjsの区分。RSSは検索終了直後のスナップショットで最大RSSではない。Node版・OS・アーキテクチャと一緒に記録し、他環境の時間と同等とはみなさない。1回測定は統計的ベンチマークではない。再現は保存集計の一致を検証するもので、別アルゴリズムによる全59駅の正当性証明ではない。

今回のPRは再現・計測手順の実装。保存済み19条件の構造確認済み、全ケースのNode実行と性能実測は独立レビュー担当に依頼する。CI未確認。#38はOpen維持。