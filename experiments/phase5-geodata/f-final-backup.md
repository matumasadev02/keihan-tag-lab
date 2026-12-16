# F2 保存と別ディレクトリ復元の実行手順

#412。既存地理データinventory（固定原本、109+18組のWikidata受領記録、主要DB）を再利用し、別のvalidationツリーも全通常ファイルの相対パス・サイズ・SHAで固定する。抽出PBF・徒歩網対照・後続実測を含む31固定成果物の固定SHAと生成スクリプト/PR参照を記録。追加4報告（#596の3報告と#600の公開履歴再生）は元JSONをvalidationツリーに保持する。別ツリーの再構築DB実体は元DBとの論理一致を記録したrebuild-summaryと区別する。F8の次の実験成果も最終凍結前に追加する。実行HEADはJSON内の値がある場合に記録し、それ以外は既存の証跡を参照する。必須ファイルが欠落していれば停止する。既存DB・成果物を上書きしない。全項目の出典と再生成対応表の最終監査は別途必要。外部通信を自動で行わない。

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
