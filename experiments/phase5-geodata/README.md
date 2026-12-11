# Phase 5 地理情報のローカル実行手順

#412、F1/F2の準備。開発・レビューはGitHubのPR、実データの取得・加工はWSLのローカル環境を基本とする。実行はオーナーが行い、取得元・権利・保存を確認する。CIでは合成検査だけを実行する。

## 1. 実行前

独立レビューを通過した対象SHAを別worktreeまたは変更のないチェックアウトで使用する。Node.js 22、Git、curl、osmium-tool、GNU timeを確認する。Ubuntuの場合は不足分だけ `sudo apt install curl osmium-tool time` で導入する。Node.jsの版は既存の環境に合わせる。取得に最低2GiBの空き容量を確認するが、加工時には別に容量を計測・確保する。

```bash
git status --short
git rev-parse HEAD
node --version
osmium --version
df -h "$HOME"
free -h
```

## 2. 原本の固定取得

[Geofabrik関西の配布一覧](https://download.geofabrik.de/asia/japan/kansai/) から実在する日付付きPBF（MD5付き）を優先し、ない場合はlatestを明示選択する。提供元のデータ時刻は取得時刻とは異なる。以下はlatestの使用例であり、版を固定するのは取得後の原本とハッシュによる。

```bash
export KEIHAN_GEODATA_DIR="$HOME/keihan-tag-geodata"
mkdir -p "$KEIHAN_GEODATA_DIR"
RUN="$KEIHAN_GEODATA_DIR/$(date -u +%Y%m%dT%H%M%SZ)"
node experiments/phase5-geodata/acquire-local.mjs \
  https://download.geofabrik.de/asia/japan/kansai-latest.osm.pbf "$RUN"
```

新規ディレクトリにPBF・提供元MD5・仮抽出境界・manifest.jsonを保存する。SHA-256/MD5は順次読み込みで計算する。取得失敗やMD5不一致、PBFヘッダ時刻の欠落時はmanifestを出さず、失敗ディレクトリを再利用しない。既存原本は上書きしない。境界は59駅の最小最大座標に上下左右0.04度を足した暫定矩形で、競技区域・実地許可・実際の徒歩範囲ではない。次の段階で境界の妥当性をレビューする。

## 3. 結果の引き渡し

`manifest.json` と `boundary.geojson` のみをチャットまたはIssueの実行記録として共有する。原本やDBをGitHubへ追加しない。原本・MD5・境界・manifestを別の非公開保管先にコピーし、再取得してSHA-256を照合する。外部保存が未確認ならF2完了扱いにしない。個人情報・認証情報・個人のホームディレクトリ名を実行記録に含めない。

## 4. 次の段階

原本の固定・境界の確認後、Osmiumによる広域抽出とタグ比較をローカルで実行する。#415のP3に対応し、全multipolygon保持と必要タグ保持の2条件を同一原本・同一境界で比較し、出力容量、参照の欠落、必要POI、処理時間、ピークメモリを記録する。現在のPRでは実抽出やDB構築を行わない。M1/C1の小規模研究は並行可能。
