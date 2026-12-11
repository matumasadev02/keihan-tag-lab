# 地理情報の中間DB・関係参照の検査

#412 F3、関連 #418。初回のB（tag-only）抽出結果を使う研究用試作。正式競技区域、利用可能地点、徒歩経路、撮影可否の判断ではない。初期SQLite中間DBは将来のGeoPackage等への変換前の原データ保全・検索・検査用とする。全POIの網羅性、名寄せ、駅の対応、実地利用条件は未確認。

## 実行

独立レビュー・マージ後、ローカルWSLで実行する。Python 3と標準ライブラリsqlite3、既存osmium-toolを利用する。新たなPythonパッケージや外部APIは不要。空き容量4GiBは最低条件であり、処理時の実測値を記録する。既存原本・抽出ディレクトリを上書きしない。

```bash
git switch main
git pull --ff-only
git status --short
python3 --version
export KEIHAN_GEODATA_DIR="$HOME/keihan-tag-geodata"
EXTRACT="$KEIHAN_GEODATA_DIR/extract-20261211T072207Z"
STAGING="$KEIHAN_GEODATA_DIR/staging-$(date -u +%Y%m%dT%H%M%SZ)"
df -h "$KEIHAN_GEODATA_DIR"
free -h
python3 -B experiments/phase5-geodata/stage-osm.py "$EXTRACT" "$STAGING"
cat "$STAGING/staging-report.json"
du -h "$STAGING"/*
```

取得記録と抽出報告の原本・境界・駅ハッシュ、対象HEAD、Bのファイル容量・ハッシュ・件数を照合する。抽出報告そのもののSHA-256も記録する。入力ファイルは処理後に再照合する。初回の固定原本専用で、別の取得版に無断で差し替えない。比較報告とPBFを別環境で再取得した検査とは区別する。

## DBと診断

[OPL仕様](https://osmcode.org/opl-file-format/) に従い、osmium catの出力を逐次処理する。投稿者名、ユーザーID、変更セット等の編集者情報は保存しない。OSMの公開タグはローカルDBに保持し、公開前には利用条件・個人情報を別途確認する。

| テーブル・ビュー | 内容 |
|---|---|
| metadata | 版・入力ハッシュ・ライセンス・帰属表示・研究用途 |
| node | 元ID・WGS84座標・暫定矩形内外・タグ |
| way | 元ID・順序付きnode参照・タグ |
| relation | 元ID・type/route属性・タグ |
| relation_member | 順序・参照種別/ID・role |
| search_tag | 初期タグ検索用索引 |
| poi_candidate | tourism/historic/amenity/leisure/artwork_type の候補オブジェクト（実体数ではない、全件発令不可） |
| missing_direct_member | DB内にない直接参照の記録 |

relationのtype/route別に件数、不完全なrelation数、欠落参照の出現回数を数える。同じ参照が複数回出る場合は出現回数として数え、osmiumの診断値との数え方の違いを確認する。入れ子のrelation、循環、閉じた面、経路制限の意味の検証は別途必要。node座標が範囲外でも参照対象として保存する。way/relationの形状組立・空間検索・名寄せ・利用条件は後続工程。条件A、広域、関西原本は保持し、必要なら固定原本から参照を補う。

staging-report.jsonだけを共有し、DB・PBFをGitHubに追加しない。DBの整合性検査、件数、SHA-256、Python/SQLite/Osmium版、所要時間、各プロセスの最大RSSを記録する。各RSSは合計の同時ピークではない。実データ処理は未実行であり、CIでは合成OPLのパース・SQLiteの欠落集計・候補の発令不可を検査する。途中失敗時は報告が生成されないため、別の新規ディレクトリで再実行する。外部バックアップの再取得照合は別途必要。
