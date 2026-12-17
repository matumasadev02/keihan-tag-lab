# F2 保存と別ディレクトリ復元の実行手順

#412。既存地理データinventory（固定原本、109+18組のWikidata受領記録、主要DB）を再利用し、別のvalidationツリーも全通常ファイルの相対パス・サイズ・SHAで固定する。抽出PBF・徒歩網対照・後続実測を含む44固定成果物の固定SHAと生成スクリプト/PR参照を記録。追加5報告（#596の3報告、#600の公開履歴再生、#611の固定非空履歴対照）は元JSONをvalidationツリーに保持する。別ツリーの再構築DB実体は元DBとの論理一致を記録したrebuild-summaryと区別する。新規必須成果が生じた場合は最終凍結前に追加する。実行HEADはJSON内の値がある場合に記録し、それ以外は既存の証跡を参照する。必須ファイルが欠落していれば停止する。既存DB・成果物を上書きしない。全項目の出典と再生成対応表の最終監査は別途必要。外部通信を自動で行わない。

## 出典と再生成情報の対応（最終版の監査用）

- OSM原本・境界・取得manifest/MD5：acquisition-evidence-2026-12-11.json の source（取得URL、データ時点、取得HEAD、ODbL-1.0）。原本は再ダウンロードで代替せず保存する。
- 抽出PBFとreport.json：extraction-evidence-2026-12-11.json、staging-evidence-2026-12-11.json、compare-local.mjs。staging.sqliteと報告はstage-osm.py、node-search.sqliteと報告はnode-search.py。各対応evidenceのheadとSHAを参照。
- 点/面・型付きID・徒歩網：node-search/area/identity-indexed/road-variants-evidence-2026-12-11.json と入口比較の固定記録、既存ビルダー、位置診断の上流SHA。OSM由来はODbL-1.0、Wikidata属性由来はCC0-1.0として別出典を維持。
- Wikidata初回109組5426 QIDと追加18組857 QID：wikidata-catalogue/target-fetch-evidence-2026-12-11.json、取得manifest・各生応答・受領記録。wikidata-catalogue.py / wikidata-target-fetch.py は取得経緯の参照であり、固定生応答の再取得を要求しない。属性・計画・階層の加工は wikidata-attributes.py / wikidata-target-plan.py / wikidata-target-attributes.py / wikidata-hierarchy.py のオフライン手順と各evidenceを参照。
- 位置不明137固有端点、102way監査と56面overlay、追加取得候補比較：今回追加した固定報告・JSONLと対応evidence、生成スクリプトを参照。way-audit.json は既存実行手順の日時付き名称も許容する。
- 後続の経路・時間方策・検索・F8の研究報告：REQUIRED のPR/スクリプト参照と各JSONのhead。別環境の再計算結果を元報告と取り違えない。

台帳は全通常ファイルのサイズとSHAを記録する。JSONにheadがないPBF/SQLite/JSONL等は上記の固定evidenceと対応する実行報告で追跡する。付随ログ等の個別由来を未確認のまま全件監査済みとしない。ライセンス情報、実行HEAD、出典・再生成手順の対応を最終審査で確認する。今回の追加13件（既存上流・診断証拠12件と受領済みF8固定非空履歴対照1件）はすべて固定SHAで照合する。既存31件と合わせて44件であり、新規取得・再生成・外部公開は行わない。

## 固定版を作成

全データ書き込みを停止し、2ツリーに認証情報や不要な個人データがないか確認する。空き容量を確認し、レビュー・統合後に実行する。ファイルが不足した場合は元の保存済み報告を探して復元する。再生成した別SHAを固定版と称しない。

```bash
set -euo pipefail
git switch main
git pull --ff-only
test -z "$(git status --porcelain)"
GEO="$HOME/keihan-tag-geodata"
VAL="$HOME/keihan-tag-validation"
mkdir -p "$HOME/geodata-backups"
OUT=$(mktemp -d "$HOME/geodata-backups/f-final-XXXXXXXX")
TOOL="$PWD/experiments/phase5-geodata/f-final-backup.py"
du -sh "$GEO" "$VAL"
df -h "$OUT"
python3 -B "$TOOL" create "$GEO" "$VAL" "$OUT/inventory.json" > "$OUT/create-summary.json"
tar -czf "$OUT/phase5-f.tar.gz" -C "$HOME" keihan-tag-geodata keihan-tag-validation
# Verify that the source still matches the frozen inventory after archiving.
EXPECTED=$(sha256sum "$OUT/inventory.json" | awk '{print $1}')
python3 -B "$TOOL" verify "$GEO" "$VAL" "$OUT/inventory.json" --expected-manifest-sha256 "$EXPECTED" > "$OUT/source-check.json"
(cd "$OUT"; sha256sum inventory.json phase5-f.tar.gz > SHA256SUMS; cat SHA256SUMS)
echo "$OUT"
```

非公開のDrive等にinventory.jsonとphase5-f.tar.gzを保存する。別の場所に記録したSHAを信頼基準とする。ダウンロード先に元ファイルをコピーして代用しない。保存先・取得日時・実際に再取得したことをオーナーが記録する。

## 外部からの復元

再取得した2ファイルを別の新規ディレクトリに配置。下の変数は実際の絶対パス・事前記録したハッシュに置換する。自分が作成しハッシュが一致したアーカイブのみを空のディレクトリに展開する。

```bash
set -euo pipefail
DOWNLOAD=/absolute/downloaded
EXPECTED_MANIFEST=RECORDED_MANIFEST_SHA256
EXPECTED_ARCHIVE=RECORDED_ARCHIVE_SHA256
printf '%s  %s\n' "$EXPECTED_MANIFEST" "$DOWNLOAD/inventory.json" "$EXPECTED_ARCHIVE" "$DOWNLOAD/phase5-f.tar.gz" | sha256sum -c -
RESTORE=$(mktemp -d "$HOME/geodata-backups/restore-XXXXXXXX")
tar -xzf "$DOWNLOAD/phase5-f.tar.gz" -C "$RESTORE" --no-same-owner
python3 -B experiments/phase5-geodata/f-final-backup.py verify \
 "$RESTORE/keihan-tag-geodata" "$RESTORE/keihan-tag-validation" \
 "$DOWNLOAD/inventory.json" --expected-manifest-sha256 "$EXPECTED_MANIFEST" > "$RESTORE/restore-summary.json"
cat "$RESTORE/restore-summary.json"
```

全ツリーの相対パス・サイズ・SHA一致の場合のみrestored-files-identical。共有はcreate-summary、restore-summary、信頼済みSHA、外部保存/再取得の経緯に限定し、原本/DB/生応答/個人パスはGitHubへ追加しない。必要に応じinventoryは非公開で共有する。F2終了の最終証拠は実行後のレビューを要する。新規必須成果物を増やす場合は最終固定版の再保全を行う。
