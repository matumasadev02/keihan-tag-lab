# F7 固定上流入力からのDB再構築比較

#412。既存ビルダーは上流の固定SHA・HEADを検査するため、変更せず固定入力を使う。中間・点・面・ID対応・徒歩A/B1/B2/B3・出入口B2E/B3Eの6処理を直列で新規出力に実行し、10 DBを旧版と比較する。全テーブル（内部shadow除外、仮想テーブル含む）、列、DDL、明示索引等、行順を正規化したSHA、整合性と外部キー検査を比較する。metadataのhead行のみ内容比較から除外し、バイトSHAも別記録。差がある場合は成功としない。処理時間、GNU timeのプロセス最大RSS、DB容量、検査時間を分離。30分/2GiBは暫定の処理群対照。子プロセスを含む同時RSS合計ではない。抽出PBF・取得属性は既存固定版で、DB再構築の出力を次の処理に渡さないため完全な連鎖再構築/統合DB全構築完了ではない。実行環境の空き容量（少なくとも4GiB、DB出力分の余裕を追加）を確認し、全書き込み停止、Git clean、元DBは変更しない。

```bash
mkdir -p "$HOME/keihan-tag-rebuild"
python3 -B experiments/phase5-geodata/f-fixed-input-rebuild.py \
 "$HOME/keihan-tag-geodata" "$HOME/keihan-tag-validation" \
 "$HOME/keihan-tag-rebuild/rebuild-$(date -u +%Y%m%dT%H%M%SZ)"
```

rebuild-summary.jsonを共有。失敗時は対応log/timeを確認し、元ファイルは変更しない。新規出力の成果物はF2最終保存に含めるか別途判断する。実入力未実行。正式規則・他レーン・最終評価ロック変更なし。
