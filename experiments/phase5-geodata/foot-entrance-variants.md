# 出入口タグ限定の徒歩網比較

#412 F5。#510の実測記録を先に統合する。B2/B3の各326隣接候補の型付きnodeに限り、railwayがsubway_entranceまたはtrain_station_entranceの場合に限り、そのタグ以外の従来判定を適用する。他のnodeやwayの判定・共有node ID・境界・構造・通行条件は変更しない。各比較条件B2E/B3Eを別DBとして構築し、旧辺の全行が変わらず残り、新辺が対象nodeに接していることを検査する。59駅の周辺分布を再集計する。駅所属・改札・通行許可・制限relationは未確認。接触から実地利用や駅接続を確定しない。

## 実行（#510と本PRの統合後）

```bash
git switch main
git pull --ff-only
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
VAR=$(find "$HOME/keihan-tag-geodata" -maxdepth 2 -name road-variants-report.json -type f -exec sha256sum {} + | awk '$1=="98566ca48061210558dcaef1addc4f0738df851c183d469af984a917b82966d3" {sub(/\/road-variants-report.json$/,"",$2);print $2;exit}')
CONTACT=$(find "$HOME/keihan-tag-geodata" -maxdepth 2 -name entrance-contact-report.json -type f -exec sha256sum {} + | awk '$1=="a76793b09ab7049e24dcc185c47c8334e1e8a88feb93e039182316dda0399e0c" {sub(/\/entrance-contact-report.json$/,"",$2);print $2;exit}')
OUT="$HOME/keihan-tag-geodata/foot-entrance-variants-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/foot-entrance-variants.py "$STAGING" "${VAR:?fixed road report not found}" "${CONTACT:?fixed contact report not found}" "$OUT"
```

通信不要、空き2GiB以上。実測未実施。正式規則・固定59駅を変更しない。
