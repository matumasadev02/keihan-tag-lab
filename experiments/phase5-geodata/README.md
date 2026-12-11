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

原本の固定・境界の確認後、Osmiumによる広域抽出とタグ比較をローカルで実行する。#415のP3に対応し、全multipolygon保持と必要タグ保持の2条件を同一原本・同一境界で比較し、出力容量、参照の欠落、必要POI、処理時間、ピークメモリを記録する。初回の取得結果は [取得記録](acquisition-evidence-2026-12-11.json) を参照。オーナーの出力を記録し、駅データと暫定境界のSHA-256、59駅の包含を別に再計算して一致確認。原本そのものの別環境での照合と外部保管は未実施。M1/C1の小規模研究は並行可能。

## 5. 固定原本からの抽出比較

実データ取得済みのディレクトリを再利用する。独立レビューとマージ後、以下を実行する。新しい取得を行わない。原本・境界・駅データのハッシュと提供元MD5を再確認し、出力は原本と別の新規ディレクトリに保存する。空き容量4GiBを最低条件とするが、実際の必要量は処理内容で増える。メモリ容量を先に確認する。比較は直列1回ずつで、キャッシュや実行順の影響がある。

```bash
git switch main
git pull --ff-only
git status --short
export KEIHAN_GEODATA_DIR="$HOME/keihan-tag-geodata"
SOURCE="$KEIHAN_GEODATA_DIR/20261211T070729Z"
RESULT="$KEIHAN_GEODATA_DIR/extract-$(date -u +%Y%m%dT%H%M%SZ)"
df -h "$KEIHAN_GEODATA_DIR"
free -h
node experiments/phase5-geodata/compare-local.mjs "$SOURCE" "$RESULT"
cat "$RESULT/report.json"
```

比較は共通の広域抽出（smart）を作った後、A: 全multipolygon保持、B: 必要タグと参照対象を保持、の2条件を実行する。タグは比較用の初期集合であり、全POIの網羅性は主張しない。[Osmium extract](https://docs.osmcode.org/osmium/latest/osmium-extract.html)、[tags-filter](https://docs.osmcode.org/osmium/latest/osmium-tags-filter.html)、[check-refs](https://docs.osmcode.org/osmium/latest/osmium-check-refs.html)、[fileinfo](https://docs.osmcode.org/osmium/latest/osmium-fileinfo.html) を参照。

各出力のSHA-256・容量・node/way/relation件数、GNU timeの秒数と最大RSS、way/rel参照確認の診断、共通タグに合うオブジェクトのOPL出力の件数・順序込みSHA-256を記録する。比較は広域抽出内に限定する。参照確認の終了値1には処理エラーも含まれるため欠落数と断定しない。参照確認が通っても形状や経路・施設許可は保証されない。report.jsonは比較記録であり自動採用の判断ではない。途中失敗では新しい出力先で再実行する。原本を再取得・変更しない。共有はreport.json（個人のローカルパスが含まれていないことを確認）と必要な診断ログに限定し、原本・抽出PBFはGitHubに追加しない。

バックアップでは元の取得ディレクトリの4ファイルを別の非公開保管先にコピーし、別の場所へ取り出したPBFと境界のSHA-256を取得記録と照合する。原本が一つしかない状態でF2を完了扱いにしない。
