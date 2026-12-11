# Wikidata直接参照先の追加取得計画

#412 F4。#463の実測記録に依存する。属性JSONLの固定SHA・容量、報告の各項目を照合し、行から実体分類・属性記述数・参照先取得状況を再集計する。延べ参照を固有QIDへまとめ、参照元QID、属性、順位、件数を保存する。

正常応答ありは再利用、既知の欠落・不一致等は保留、未要求で非推奨順位の記述からしか参照されないものも保留する。それ以外の未要求QIDを追加取得候補とし、数値順で最大50件の組に分ける。順位による事実確認は行わず、修飾子・時間条件の検査は後続とする。追加取得候補は未承認の計画であり、通信、ID置換、再帰的な階層探索、実地発令を行わない。既存入力は変更しない。

## 実行（#463と本PRのレビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
ATTR="$HOME/keihan-tag-geodata/wikidata-attributes-20261211T104717Z"
TARGET="$HOME/keihan-tag-geodata/wikidata-target-plan-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/wikidata-target-plan.py "$ATTR" "$TARGET"
cat "$TARGET/target-plan-report.json"
```

通信・追加パッケージ不要。空き容量1GiB以上。出力は計画と集計報告。固有参照先数・追加候補数・必要組数を確認してから取得範囲を判断する。合成試験は重複参照、既知例外、非推奨のみ、フラグ不一致、50件上限を確認する。実測・追加取得は未実施、正式規則・固定59駅は変更しない。
