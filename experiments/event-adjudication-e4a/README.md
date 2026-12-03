# E4a: E2/E3統合adapter・接続回帰（#20、未採用）

基準 main `c095e2bb556a1369fc66b017de1f45158cf8e637`（#99）。[E2](../event-adjudication-e2/README.md)・[E3](../event-adjudication-e3/README.md)本体は変更しない。

```sh
node --check experiments/event-adjudication-e4a/adapter.mjs
node --test tests/event-adjudication-e2.test.mjs tests/event-adjudication-e3.test.mjs tests/event-adjudication-e4a.test.mjs
```

## 合成ログの契約

- 単一イニングの認証済み合成記録。actor/inning/id、発生tickまたは区間、受信tick・一意seq、gate、検証結果と時刻を共有。受信seqは単調なサーバ受理順、同受信tickはseqで区別。seqと受信時刻の逆転や異なる同seqは入力契約違反として拒否する。gate/actorの認証は外部前提で、本adapter自体が署名や位置を認証するわけではない。
- runner/hunters/systemActorsは相互に排他、captureは鬼、サブの生成結果/システム中断はsystem、プレイヤー操作/達成はrunner。actor+idの共通名前空間を使い、E3のidへ衝突しないJSONタプルで変換。最初の認証済み受理を保持（後続同一内容はretry、異内容は隔離）。新たな検証結果は同一受理記録のスナップショットとして提供される前提。実際の更新競合・認証・受信欠落・監査保管は未実装。
- E2と同じ半開境界、未来/開始前/遅着の拒否、受理可能区間下端lo+W+Vの検証締切。区間を点時刻に昇格しない。E2には捕捉とmainの二値達成だけ、E3には確定済み点時刻のライフサイクル操作だけを渡す。E2が例外または未確定なら通常のE3/台帳へ進めない。
- E2が二値達成を確定できても、時刻が変われば依存サブ状態が変化し得るため、終端前の未解決非capture操作が一つでも残ればreview-required（保守的候補。無関係な操作までブロックし得るのでE4cで例外誘発を分析）。終端以降は競技に影響しない。E3の達成/放棄未解決やE2/E3のmain分類不一致もreview-required。発令tickそのものの達成はE2とE3で差があり得るため反例を固定し、自動採用しない。統合後の正式な優先判断はE5。
- #99 P3: 同tickの中断は通常要求より優先するため、低seqの新規要求が高seqの正当な中断で解放された枠を使用できる。権限外の中断はscope拒否。実際の受理時UI・要求取消・参加者認識は未検証。
- E3終了記録を{id,payload}へ変換し、E2のmain二値結果を二重計上しない。payloadは研究用終了記録のみ、得点・資源・役割交代を実際に配信しない。E2の得点は正規化された内部参考値、3チームは捕捉集合だけで配分しない。
- pending/review-requiredは台帳不変・効果0。通常結果の意味的内容とrevisionを比較し同一再送は効果0。監査ログは確定内容から分離。変更後の再確定は拒否し、E3のcorrectへ明示的に送る（自動訂正・例外の勝敗確定なし）。既存台帳は信頼済みの純粋モデル入力であり実DB/outboxではない。

## 検証範囲

E4a 11グループ（6イベント720配列順列）、E2 15・E3 14グループを同一CIで実行。統合、ID、権限分類、受信窓、期限、異常・未確定時の副作用抑制、同tick枠、台帳再送/訂正、三チーム集合を対象。実際の通信・署名・時計誤差・永続性・公開スケジューラ・間接情報漏洩は未実装。E4b遅延感度、E4c逆誘因、E4d予約予算、E4e公開漏洩・残リスクへ進む。共通索引とCI名の整理は並行PRとの競合回避・チェック名維持のため別途。正式ルール・決定ID・製品コードは変更しない。#20継続。
