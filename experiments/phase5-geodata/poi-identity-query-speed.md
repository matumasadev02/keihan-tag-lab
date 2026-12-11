# 同一実体候補DBのSQL改善と比較

#412 F3/F4。旧版はPOI候補viewの結合を繰り返す。新版は同じ5種タグの存在を型付きIDと主キーで調べるEXISTSに置換する。旧SQLを合成比較用に残し、論理行と集計の一致を試験する。新規報告にEXPLAIN QUERY PLANの詳細と3段階の時間を含める。実DBでの高速化率・旧版の遅延原因は未確認。

## 実行（#480と本PRの独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
ATTR="$HOME/keihan-tag-geodata/wikidata-attributes-20261211T104717Z"
OLD="$HOME/keihan-tag-geodata/identity-links-20261211T131532Z"
NEW="$HOME/keihan-tag-geodata/identity-links-indexed-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/poi-identity-links.py "$STAGING" "$ATTR" "$NEW" \
  && python3 -B experiments/phase5-geodata/poi-identity-compare.py "$OLD" "$NEW"
```

元DBを変更せず、新DBを別ディレクトリに構築する。比較は#480の固定旧DB・報告、新DB・報告のSHAと集計を照合し、3表の全論理行を型付きキー順で比較する。実行HEADやDBの物理配置は異なり得るため比較対象にしない。時間比較は歴史的実行1回と今回1回であり、厳密な対照実験ではない。名称・位置・名寄せ確定・通行・発令を変更しない。正式規則と固定59駅を変更しない。
