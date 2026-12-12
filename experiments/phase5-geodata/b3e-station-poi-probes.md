# B3Eの固定3駅・12出入口候補からの往復経路比較

#412 F5/F8、#543の実測に基づく。2026-12-12に京阪公式駅情報で祇園四条 KH39、六地蔵 KH73、宇治 KH77を照合（https://www.keihan.co.jp/traffic/station/162/info.html 、https://www.keihan.co.jp/traffic/station/314/info.html 、https://www.keihan.co.jp/traffic/station/310/info.html）。宇治のOSM refは欠測。公式駅情報はOSM nodeの所属・利用可能性・Wikidata IDを独立に立証しない。全12件のrole空欄、所属unknownを保持。

B3Eの同一頂点12件を始点とする限定研究。各駅半径1km内の既存点候補のうちB3Eに同一IDで存在する先頭3件（直線距離・ID順、既知の学校等のタグと固定出入口除外）を全始点で共通の終点とする。最大36組・72方向、既存制限除外と探索上限を使用。往復は別々に探索するが無向試験網のため現実の方向別通行を保証しない。経路が得られなくても対象変更なし。B3に始点がないことを再確認し、B3を基準として保持する。実データ正例を保証しない。

```bash
python3 -B experiments/phase5-geodata/b3e-station-poi-probes.py "$OPERATOR" "$GRAPH" "$RESULT/b3e-station-poi-probes.json"
```

OPERATORは固定station-operator-evidence.json、GRAPHは固定B3E.sqlite、RESULTは新規結果ディレクトリ。実DB未実行。正式規則、他レーン、最終評価ロック変更なし。
