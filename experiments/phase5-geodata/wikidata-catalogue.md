# Wikidata全件取得と途中再開

#412 F4、#446の実測記録に依存。両PRの独立レビュー・マージ後に実行する。固定検索DB・報告・成功したpilotの計画SHAと端末要約を照合し、2応答のハッシュ・容量・QID分類・取得時刻・版を再検査して別ディレクトリにコピーする。pilotの元ファイルは変更しない。残り107バッチを順次取得する。出力先に同じ計画を保存し、各成功バッチの生JSONと受領記録を一つのディレクトリとして公開する。中断時の未完成ディレクトリは完了とみなさない。再実行では既存バッチのSHA・分類・順序を検査し、同じバッチを再取得しない。別の版の検索DB・pilot・計画は混ぜない。同時実行はロックで拒否する。

既定では一実行あたり新規20バッチ、明示指定で最大109バッチまで。通信は --fetch の場合のみ、5秒以上のバッチ間隔、maxlag=5、最大3試行、Retry-After、応答上限32MiBを維持。最悪容量と1GiB余裕を事前確認する。全107残バッチを一度に指定する場合は約4.35GiBの空きが必要。API側の遅延や制限で停止した場合、復旧を確認して同じ出力先で再開する。再試行を無制限に続けない。通信しない場合もローカルpilotの取り込みと検査を行う。

```bash
git switch main
git pull --ff-only
git status --short
printf '%s\n' "$SEARCH" "$PILOT"
CATALOGUE="$HOME/keihan-tag-geodata/wikidata-catalogue-20261211"
python3 -B experiments/phase5-geodata/wikidata-catalogue.py "$SEARCH" "$PILOT" "$CATALOGUE"
read -r -p 'Wikidata contact: ' CONTACT
export KEIHAN_WIKIDATA_USER_AGENT="KeihanTagLab/0.1 ($CONTACT)"
unset CONTACT
python3 -B experiments/phase5-geodata/wikidata-catalogue.py "$SEARCH" "$PILOT" "$CATALOGUE" --fetch --max-new-batches 20
unset KEIHAN_WIKIDATA_USER_AGENT
```

変数が失われた場合は成功したpilot・検索ディレクトリを実際のパスで指定する。再開時の出力先は同じものを使う。各実行で別名の集計報告を出す。途中失敗時も完了バッチは保存される。未完成ディレクトリは削除せずに検査し、元の計画・完了データは編集しない。報告の集計のみ共有する。連絡先や生応答をGitに追加しない。

全QIDの応答分類が完了しても、全実体の存在や属性の正しさを意味しない。取得時刻・版の異なる応答集合であり、同一時点のWikidata全体ではない。属性の確認、名寄せ、OSMとの統合、発令、外部バックアップは別工程。合成試験では取り込み、ハッシュ不一致、欠落、再開と中断時の扱いを検査する。実APIと実pilot入力の再開は未実施。
