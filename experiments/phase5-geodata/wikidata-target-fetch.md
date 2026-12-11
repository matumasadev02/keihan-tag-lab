# Wikidata直接参照先の追加取得

#412 F4。#476の固定実測記録に依存する。計画本体のSHA・容量・報告項目・参照先分類・857件18組を照合する。追加取得候補のみを対象とし、既取得3件と非推奨のみ2件は要求しない。既知例外の再取得、自動ID置換、再帰探索は行わない。既存pilotの固定エンドポイント、逐次通信、5秒間隔、maxlag、再試行上限3、応答上限32MiB、リダイレクト拒否を再利用する。catalogueの受領記録・SHA照合・排他制御・未完了領域と完了領域の分離を再利用する。通信は明示指定のみ、既完了の組を再要求しない。同一出力先で再開する。

## 実行（#476と本PRのレビュー・マージ後）

前回のTARGETを使用する。変数が失われた場合は固定計画SHAと一致するディレクトリを指定する。

```bash
git switch main
git pull --ff-only
git status --short

FETCH="$HOME/keihan-tag-geodata/wikidata-direct-targets-20261211"
python3 -B experiments/phase5-geodata/wikidata-target-fetch.py "${TARGET:?set the fixed target plan directory}" "$FETCH"

read -r -p 'Wikidata contact: ' CONTACT
export KEIHAN_WIKIDATA_USER_AGENT="KeihanTagLab/0.1 ($CONTACT)"
unset CONTACT
python3 -B experiments/phase5-geodata/wikidata-target-fetch.py "$TARGET" "$FETCH" --fetch --max-new-batches 18
unset KEIHAN_WIKIDATA_USER_AGENT
```

初回の通信なし実行で計画・保存先を確認する。明示通信は最大18組、既取得を除く。最悪時の残組数×32MiBに加え1GiBの空きを要求。通信が途中で停止した場合は同一出力先・同一計画で再実行する。連絡先はログや保存記録に書かない。報告は毎回新規ファイル。正常応答・不一致・欠落等を区別し、完了は全要求の分類完了を意味する。CC0応答はODbL由来DBと別保存。実通信は未実施、順位・意味・位置・発令は未確認。合成試験で計画の改変、除外対象、途中再開、既完了組の再要求防止、改変された応答の拒否を確認する。正式規則と固定59駅は変更しない。
