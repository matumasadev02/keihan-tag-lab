# 点候補の空間検索と属性調査

#412 F3/F4/F5の準備、#427の初回構築記録に依存。実行は両PRがレビュー・マージされた後。SQLite中間DBから暫定矩形内のnode候補のみ別DBに登録し、R-treeの矩形候補と球面距離で検索する。way/relationの形状や実体の名寄せは未処理。すべて発令不可。駅代表点から500/1000/2000mの候補数は重複を許す駅別の参考集計であり、徒歩距離・所要時間・駅出入口の照合ではない。

Wikidataタグは全中間DBのOSMオブジェクトから単一の妥当なQID形式のみ集計し、別テーブルにQIDと出現数を保持。複数値や形式違いは未確認として件数を記録する。QIDの同一性はPOIの同一性を意味しない。ネットワーク取得は行わない。初期POIタグ・駅関連タグの値の上位20件、直接参照欠落のあるrestrictionのID・制限関連タグ・欠落メンバーを記録。徒歩適用の判断は未確認。入力DBと報告の固定版を照合し、元DBは読み取り専用で開き、処理後に再照合する。

## 実行

```bash
git switch main
git pull --ff-only
git status --short
export KEIHAN_GEODATA_DIR="$HOME/keihan-tag-geodata"
STAGING="$KEIHAN_GEODATA_DIR/staging-20261211T074611Z"
SEARCH="$KEIHAN_GEODATA_DIR/search-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/node-search.py "$STAGING" "$SEARCH"
cat "$SEARCH/node-search-report.json"
du -h "$SEARCH"/*
```

空き容量最低1GiB、SQLiteのR-treeが必要。追加パッケージ不要。出力は別ディレクトリ。reportにはOSMの公開属性値・制限IDが含まれるため共有前に個人情報や不用意な施設情報を含まないか確認し、必要な集計だけ共有してよい。DB本体はGitHubに追加しない。外部バックアップ、GeoPackage・精密測地計算、面形状・名寄せ・経路・現地利用は後続。合成試験では点と範囲外の除外、重複QID、形式不正、距離検査、発令不可、制限欠落の分類を確認する。実DBは未実行。#423のUTF-8指定とパス検査の追加試験も含む。
