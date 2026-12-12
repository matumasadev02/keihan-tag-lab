# 固定駅の事業者別根拠比較

#412 F3/F5、#536 実測報告の固定SHA、59駅、46固有出入口・延べ66ヒントを照合。駅名は既存盤面の事業者接頭辞/括弧を限定除去しNFKC、OSM name/name:jaを比較。明示operator別名と複数事業者、未知、別駅を区別。元stagingの直接member・nodeタグ、B3/B3Eでの同一node存在を検査。出入口role空欄や同名を根拠に昇格しない。駅番号/QIDは証跡として保持し、独立対応がないため照合済みとはしない。研究接続0、実地許可未確認。

```bash
python3 -B experiments/phase5-geodata/station-operator-evidence.py "$AUDIT" "$OUT/entrance-variants/B3E.sqlite" "$HOME/keihan-tag-validation/station-operator-evidence-$(date -u +%Y%m%dT%H%M%SZ).json"
```

AUDITは#536実測station-relation-audit.json、OUTは#528固定実行ディレクトリ。実DB未実行。正式規則変更なし。
