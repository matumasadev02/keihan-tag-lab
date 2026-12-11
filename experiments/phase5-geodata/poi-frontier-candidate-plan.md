# 分類境界の追加取得候補計画（通信なし）

#412 F4、#511 #515。固定の順位出力・報告、階層境界・報告、初回/追加属性をハッシュで照合し、QIDの一意性、既要求集合との非重複、全境界との一致、POI優先順、選択組数を検査する。50/100/200件から選択し、最大200件の候補JSONを新規作成する。取得用マニフェストと異なるスキーマで、fetchAuthorized=false、missionEligible=falseを固定する。通信・取得・再帰展開・意味認定は行わない。取得実行は候補の用途、利用条件、固定SHAと停止条件の確認、別途了承・取得実装レビューが必要。取得を見送る場合は実行不要。

```bash
git switch main
git pull --ff-only
GEO="$HOME/keihan-tag-geodata"
PRIORITY=$(find "$GEO" -maxdepth 2 -name priority-report.json -type f -exec sha256sum {} + | awk '$1=="1651d475cb20e598b42e808aa1be73335cb60797ce2c80b1b08f07f82a285957" {sub(/\/priority-report.json$/,"",$2);print $2;exit}')
GRAPH=$(find "$GEO" -maxdepth 2 -name hierarchy-report.json -type f -exec sha256sum {} + | awk '$1=="a8893c830cf3ff861d159665c9a44d61d5eae6c41a4f5fa118c1139ccf495e04" {sub(/\/hierarchy-report.json$/,"",$2);print $2;exit}')
python3 -B experiments/phase5-geodata/poi-frontier-candidate-plan.py \
  "${PRIORITY:?fixed priority not found}" "${GRAPH:?fixed graph not found}" \
  "$GEO/wikidata-attributes-20261211T104717Z" "$GEO/wikidata-target-attributes-20261211T135532Z" \
  "$GEO/frontier-candidates-$(date -u +%Y%m%dT%H%M%SZ).json" --budget 200
```

合成試験は決定的順序、重複、既要求、欠落、件数上限、不正状態を検証。実入力はローカル未取得。正式規則・他レーン・固定59駅変更なし。
