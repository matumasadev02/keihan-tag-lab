# 地理データ保存・復元の照合

#412 F2。取得・DB構築・閲覧サーバーなど全書き込み処理を停止してから実行する。固定原本、境界、初回109組と追加18組の生応答・受領記録、主要加工DB/報告・属性を既存SHAに照合する。データディレクトリ内の全通常ファイルの相対パス・容量・SHAを記録する。リンク、未完の受領ディレクトリ、SQLiteの付随ファイルがある場合は停止し、原因を確認する。削除や上書きはしない。元のディレクトリと復元先は別にする。外部保存を自動実行しない。

## 実行（独立レビュー・統合後）

```bash
git switch main
git pull --ff-only
GEO="$PWD/experiments/phase5-geodata/geodata-backup-inventory.py"
mkdir -p "$HOME/geodata-backups"
BASE="$HOME/geodata-backups/phase5-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B "$GEO" create "$HOME/keihan-tag-geodata" "$BASE.inventory.json" &&
  tar -czf "$BASE.tar.gz" -C "$HOME" keihan-tag-geodata &&
  sha256sum "$BASE.inventory.json" "$BASE.tar.gz"
```

最後の2つのSHAは別の場所にも記録する。2ファイルを非公開Drive等へアップロードし、別ディレクトリへダウンロードして記録済みSHAと一致することを確認する。ダウンロードした自分のアーカイブだけを空の復元先へ展開し、次を実行する。

```bash
python3 -B "$GEO" verify /absolute/restored/keihan-tag-geodata /absolute/downloaded.inventory.json --expected-manifest-sha256 RECORDed_SHA256
```

上記のパスとSHAは実際の値に置換する。全相対パス・サイズ・SHA一致時のみ restored-files-identical。外部からの再取得経緯はオーナーが記録する。コピー後に新しい実験を行った場合は最終固定版で再作成する。この実装は外部保存の実行や実地利用の証明ではない。正式規則変更なし。
