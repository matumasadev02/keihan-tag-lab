# 固定原本を用いた通行制限の参照検査

#412 F3/F5、#434。既存検索報告で欠落が確認された5件のrestrictionに限定する。公式規則・通行許可は変更しない。[Osmium getid](https://docs.osmcode.org/osmium/latest/osmium-getid.html) の --add-referenced で固定関西原本から指定relationと参照先を別PBFへ取り出す。終了値1はID欠落または処理失敗を含むため、それだけで原本に存在しないと断定しない。取り出した部分集合を検査し、元のrelation属性・メンバー一致、欠落wayの存在とnode参照、直接欠落を報告する。子relation全体の完全性・面形状・経路制限の意味は未確認。元DBや原本を変更しない。

## 実行

レビュー・マージ後にWSLで実行する。Wikidata試験と独立であり、追加通信・追加パッケージ不要。最低1GiB空き容量。

```bash
git switch main
git pull --ff-only
git status --short
RAW="$HOME/keihan-tag-geodata/20261211T070729Z"
AUDIT="$HOME/keihan-tag-geodata/restriction-audit-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/restriction-audit.py "$RAW" "$AUDIT"
cat "$AUDIT/restriction-report.json"
du -h "$AUDIT"/*
```

原本容量とSHAを記録と照合し、処理後に再照合する。終了値と診断ログはローカル保存し、報告には制限関連タグと参照IDのみ出力する。必要な集計を共有し、PBFはGitHubに追加しない。原本が確認できない場合は停止し、別の版で代替しない。CIは合成OPLの検査だけで、実原本処理は未実施。徒歩制限の適用・実際の通行可否は全件未確認のままとする。
