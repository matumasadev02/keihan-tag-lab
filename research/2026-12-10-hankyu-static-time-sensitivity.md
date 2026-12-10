# 阪急高槻市普通2系統の時分感度：静的経路の予備比較（#227 / #40）

2026-12-10 JST。研究用の未採用条件。#227 の第4回調査で提案した T6/T12/T18 の静的な影響だけを計算する。実ダイヤ・時刻依存探索・対戦シミュレーションの結果ではない。

## 固定入力・比較条件

取得参照: #366 マージ後の main `dc7c260b62685d9fded3da0aa7601f7833e8cdf4`。

| 入力 | Git blob SHA |
|---|---|
| data/keihan-3way/stations.json | 3ea50316c987e6c33746fc77c18bd094747fb7d9 |
| data/keihan-3way/rail-edges.json | efb6d6465d26d7877e9524a57683ff75072cc0c2 |
| data/keihan-3way/walk-edges.json | 8eb32b9a39f2e6f812efb4a2afefd2d4987bb393 |

対象は `hk_local_umeda_takatsuki` と `hk_local_tengachaya_takatsuki` の淡路〜南茨木、南茨木〜茨木市、茨木市〜高槻市（各9・3・6分、計6辺）。T6/T12/T18では各辺を両方向に2/4/6分延長する。その他の辺と駅は固定。均等配分は合成条件であり実時刻の再現ではない。

59駅の無順序ペア1711組について、鉄道辺の travelMinutes、徒歩辺の walkMinutes を無向辺の重みとし、並行辺は最小重みを使う。Floyd–Warshall 法で全駅間の最短時分を求める。待ち時間、乗換の制約、列車の継続乗車、確保・観測・役割・得点は含めない。比較Aは全種別と徒歩（D027無ポイント対照に近い静的条件）、比較Bは grade=local と徒歩（旧研究用の制限仮説であり採用ルールではない）。到達不能は率・分位点の分母から除外し、到達可能数を別に記録する。p90は昇順の ceil(0.9×n) 番目。

## 実行結果

GitHubから固定JSONを取得し、JavaScript実行環境で計算した。対象6辺と駅数を確認。各条件で対照から到達可能性が変わらず、有限な最短時分が減少しないことも検査した。

| 条件 | 全種別＋徒歩 到達可能組 | 変化組 | p90（分） | 普通＋徒歩 到達可能組 | 変化組 | 増加合計（分） | 最大増加（分） | p90（分） |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| T6 | 1711 | 0 | 48 | 1278 | 142 | 529 | 6 | 92 |
| T12 | 1711 | 0 | 48 | 1278 | 142 | 874 | 12 | 93 |
| T18 | 1711 | 0 | 48 | 1278 | 142 | 1155 | 18 | 94 |

普通＋徒歩では到達可能組の142/1278（約11.1%）が影響を受ける。最大増加の例は淡路〜高槻市（対照18分→24/30/36分）。T12/T18では迂回のため、対象2系統の終端時分増加と最短時分増加が一致しない場合もある。

## 再現手順

固定参照で3 JSONを読み、下記の計算を行う。コードは実行時の計算を再現するための記述で、リポジトリに置いた実行用スクリプトではない。

```js
// stations, rail, walk は上記の各 JSON 配列。
const ids = stations.map(s => s.id);
const index = new Map(ids.map((id, i) => [id, i]));
const target = new Set(["hk_local_umeda_takatsuki", "hk_local_tengachaya_takatsuki"]);
const links = new Set(["hk_awaji|hk_minami_ibaraki",
  "hk_minami_ibaraki|hk_ibarakishi", "hk_ibarakishi|hk_takatsukishi"]);
const affected = e => target.has(e.serviceId)
  && links.has(e.fromStationId + "|" + e.toStationId);
if (ids.length !== 59 || rail.filter(affected).length !== 6) throw Error("input mismatch");
function distances(extra, localOnly) {
  const d = ids.map((_, i) => ids.map((_, j) => i === j ? 0 : Infinity));
  function add(a, b, w) {
    const i = index.get(a), j = index.get(b);
    if (i === undefined || j === undefined || !Number.isFinite(w) || w <= 0)
      throw Error("invalid edge");
    d[i][j] = d[j][i] = Math.min(d[i][j], w);
  }
  for (const e of rail) if (!localOnly || e.grade === "local")
    add(e.fromStationId, e.toStationId, e.travelMinutes + (affected(e) ? extra : 0));
  for (const e of walk) add(e.fromStationId, e.toStationId, e.walkMinutes);
  for (let k = 0; k < ids.length; k++)
    for (let i = 0; i < ids.length; i++)
      for (let j = 0; j < ids.length; j++)
        d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
  return d;
}
for (const localOnly of [false, true]) {
  const base = distances(0, localOnly);
  for (const extra of [2, 4, 6]) {
    const d = distances(extra, localOnly);
    let changed = 0, sum = 0, max = 0;
    const all = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      if (Number.isFinite(base[i][j]) !== Number.isFinite(d[i][j]) || d[i][j] < base[i][j])
        throw Error("invariant violation");
      if (!Number.isFinite(d[i][j])) continue;
      all.push(d[i][j]);
      const delta = d[i][j] - base[i][j];
      if (delta > 0) { changed++; sum += delta; max = Math.max(max, delta); }
    }
    all.sort((a,b) => a-b);
    console.log({localOnly, extra, reachable: all.length, changed, sum, max,
      p90: all[Math.ceil(.9 * all.length) - 1]});
  }
}
```

## 解釈と後続

全種別の静的最短時分は変わらないが、実際の待ちや乗車中の行動、乗換、確保機会は変化し得る。静的比較の差が0であることは対戦への影響がない証拠ではない。普通制限はD027の採用済み無ポイント対照とは別の仮説である。実時刻を固定していないので、この結果を料金や実地の安全性の根拠にしない。

次は時刻表の位相と乗降可能性を維持する別の合成条件で時刻依存経路比較、その後に必要なら固定シード対戦を行う。#227 の原典・利用条件確認は別途継続。正式データ、既存の合成入力、ルールを変更しない。今回は静的計算のみ実行。Node.jsローカル全回帰、日本語表現検査、独立再計算は未実施。
