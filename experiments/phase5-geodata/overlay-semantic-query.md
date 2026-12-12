# 固定56面候補を含む意味検索比較

#412 F3/F6、#538実測報告をSHAで固定。元の4入力SHAにoverlay SHAを加えた新スナップショット。元DBを変更せず既存全域意味検索を再利用し、同じ要求に対する基準・拡張・追加候補のみの件数/結果/検索時間を比較。型付きID重複拒否、追加候補の経路状態はunknown、発令不可。複数駅の空間検索・経路統合は面接続が未確定のため対象外。反復性能は別途測る。

```bash
python3 -B experiments/phase5-geodata/overlay-semantic-query.py --overlay "$INPUT/area-overlay.json" --snapshot
python3 -B experiments/phase5-geodata/overlay-semantic-query.py --overlay "$INPUT/area-overlay.json" --query "$HOME/overlay-query.json"
```

queryは既存semanticの形式でsnapshotIdを置換。例えば historic=castle、name=二条城。実DB未実行。正式規則変更なし。
