# E2: 共通周期ダイヤ生成（#38、未採用の比較モデル）

E1の有限時刻表へ、現行の線形投影グラフから方向別の周期便を入力する。実時刻表・正式競技規則・運転整理・安全保証ではない。データの来歴と品質は #39、実地は #41、基礎移動/資源は #21 で追跡。基準main `c71f6e61fb669564e944771c2937bb7817af4819`（59駅・122鉄道辺・21徒歩辺、21系統）。

## API・再現

```js
import {readFileSync} from "node:fs";
import {loadGraph} from "./scripts/validate-graph.mjs";
import {generatePeriodicSchedule} from "./engine/routing/periodic-schedule.mjs";
import {createRoutingEngine} from "./engine/routing/earliest-arrival.mjs";
const graph=loadGraph();
const hankyu=JSON.parse(readFileSync("data/keihan-3way/hankyu-service-patterns.json","utf8"));
const scenario=generatePeriodicSchedule(graph,hankyu,{
 horizon:23400, firstDeparture:0, lastDeparture:23400,
 dwellSeconds:20, seed:20261202,
 buffers:{initial:0,walk:120,samePlatform:60,differentPlatform:180}
});
const engine=createRoutingEngine(scenario.input);
const result=engine.earliestArrival({origin:"jr_takatsuki",destination:"jr_kyoto",startTime:3600});
```

シナリオ時刻原点から秒。設定はすべて明示する。phase seedは符号なし32bit整数。seedと方向キーの決定論的32bit FNV型ハッシュをheadwayで剰余（統計的独立/実際の位相分布は保証しない）。またはseedの代わりにmanifest.phases（全方向のkey, phaseSeconds）を指定する。欠落・重複・範囲外は拒否。同一版のグラフ、設定、位相ベクトルで全員の同じ有限時刻表を一度生成し、同一scenario.inputを共有する。各検索は再抽選しない。E3ではデータ版、設定、位相ベクトルを保存する。生成済み時刻表の秘密状態や他者の経路を公開するAPIではない。

## モデル上の仮定

- 系統キーは構造CIと一致する explicit ID または fallback (company,line group,grade)。京阪本線・鴨東線は共通fallback。名前衝突を避けるためJSON tupleで名前空間を分離。全辺が同一headwayの線形パスであることを要求し、混在時はエラー（最小/最大を勝手に選ばない）。
- 阪急京都・千里線6系統は既存manifestの方向ID・物理停車列・盤面投影・区間時分を照合して使用。物理停車列はメタデータであり、未収録駅に時刻や競技上の乗降権を捏造しない。残る15系統は盤面投影のみ、辞書順の端点からforwardとそのreverseを構成。物理的中間停車は未確認。すべての方向別時分/間隔は対称近似。JR快速等の投影停車が実際の停車を保証しない。
- 1つの方向キーにつきheadway h、phase phi（0<=phi<h）。始発側発車 t は t mod h = phi、firstDeparture<=t<=lastDeparture。シナリオ原点を固定するため運行窓を変更しても位相はずれない。firstDepartureより前の既存便は生成しない（cold start）。運行窓は投影始発側の発車範囲であり実際の初終電時刻ではない。盤面外からの列車や途中始発を新規に推定せず、既存の短系統のみ別便として生成。E3でwarm-up/開始境界の感度を比較する。
- 区間時分Tは途中駅では発車→次発車、終端では発車→到着とみなす近似。途中到着を次発車−dwellとし、dwell<T。所要時間を二重加算しない。初端・終端の停車時間は0。連続乗車は同一tripId、逆方向は別tripId、折返し直通なし。乗降は盤面停車点のみ（初端は乗車のみ、終端は降車のみ、中間は両方）。方向・系統キーを仮想ホームとするため別系統・逆方向は異ホーム扱い。実ホーム共用・乗換緩衝は未確認。
- horizonは閉区間[0,H]。到着がH以内の最長prefixだけ残す（最後の発車はmin(予定発車,H)、最後の乗車は不可）。到着イベントが2つ未満の便は除外。途中の到着・降車を消さないため全便を終端到着基準で落とさない。切詰められた便はmanifestに記録し、実終着や折返しを意味しない。Hの外へ走る最終区間上の初期状態はE1に渡せない。終端近くの比較は境界影響を分けて評価。全21徒歩辺は双方向の正時間リンクに変換。
- 全て非負安全整数秒。巨大入力は候補便10万・上限見積り停車イベント100万を超えると生成前に拒否（切り捨てではない）。探索の大規模性能は未評価。返り値は E1 にそのまま渡せる input と、各方向・位相・便のID・切詰めの manifest。入力・出力を他プレイヤーに公開するものではない。

## 現行データでの動作確認

上記の仮設定（390分、seed 20261202、停車20秒、緩衝0/120/60/180秒）で、系統21、方向42、候補発車1176、生成便1165、切詰め68、2停車未満の除外11、有向徒歩42。阪急準急の大阪梅田→京都河原町は元の62分を保持。例: JR高槻→JR京都、時刻3600秒出発の最早到着4420秒（所要820秒）。実乗車時刻ではない。

`node --test tests/routing-periodic-schedule.test.mjs`。全方向・各辺・物理停車列の対応、phase再現・配列順不変、全便の時刻・乗降・窓・切詰め、停車時間、E1への入力と途中開始、異常値を検証。E3の全59駅比較やM0/M2、無料基礎移動の候補比較はここでは行わない。E3では無料対象の部分区間を指定しても別の架空直通便を生成しないよう、既存便の利用制約として扱う方法を別途設計する。未採用仮説・現行件数固定の研究比較を恒久仕様として強制しない。
