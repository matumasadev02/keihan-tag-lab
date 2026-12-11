# 追加取得分の直接属性と参照先の応答状況

#412 F4。#486の実測記録を先に統合する。固定属性JSONL、計画、追加取得manifest、報告、全18組の受領記録と生応答を再照合する。追加857件から日本語・英語の名称・別名・説明およびP31/P279/P180/P547を既存抽出処理で取り出す。追加分は別JSONLに保持する。元の属性は変更しない。追加分のtargetResponsePresentとdirectTargetOccurrencesは追加バッチ内の応答のみを表す。初回・追加を合わせた応答状態はcombinedTargetCoverageに分けて記録する。非推奨以外の未解決参照先の固有件数を属性別・初回/追加別に集計する。階層の意味や真偽、順位の適用条件、循環、再帰展開、発令は判定しない。

## 実行（#486と本PRの独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
ATTR="$HOME/keihan-tag-geodata/wikidata-attributes-20261211T104717Z"
EXPECTED="3726f2b947f67b6dbb2296c045df444b893faae527ca43a99c1861de4ca1bdb1"
unset TARGET
for d in "$HOME"/keihan-tag-geodata/wikidata-target-plan-*; do
  [ -f "$d/target-plan.json" ] || continue
  if [ "$(sha256sum "$d/target-plan.json" | cut -d ' ' -f 1)" = "$EXPECTED" ]; then
    TARGET="$d"
    break
  fi
done
FETCH="$HOME/keihan-tag-geodata/wikidata-direct-targets-20261211"
OUT="$HOME/keihan-tag-geodata/wikidata-target-attributes-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/wikidata-target-attributes.py "$ATTR" "${TARGET:?fixed plan not found}" "$FETCH" "$OUT"
```

通信・追加パッケージ不要。空き容量1GiB以上。初回と追加のQIDが重複しないことを確認する。合成試験で追加応答による解決、既知欠落、非推奨のみの記述、重複参照、異常入力を検査する。実データ未計測、正式規則・固定59駅は変更しない。
