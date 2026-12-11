# Wikidata属性取得の小規模試験

#412 F4。#434の固定検索記録に依存するため両PRレビュー・マージ後に実行する。5426 QIDを最大50件のバッチに分け、全109バッチの計画を固定保存する。初回はID順の先頭2バッチ（100件）だけを取得する。代表性のある標本ではない。取得を指定しない場合は通信しない。追加パッケージ・認証・課金不要。

[Wikidata構造化データの利用条件](https://www.wikidata.org/wiki/Wikidata:Licensing)、[wbgetentities](https://www.wikidata.org/w/api.php?action=help&modules=wbgetentities)、[API利用作法](https://www.mediawiki.org/wiki/API:Etiquette)、[maxlag](https://www.mediawiki.org/wiki/Manual:Maxlag_parameter)、[利用制限](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits) を参照。User-Agentに連絡可能な情報を設定し、直列、バッチ間5秒、maxlag=5、Retry-After優先、各バッチ最大3試行。長い待機指定や想定外エラーでは中断する。HTTPリダイレクトを自動追跡しない。個人の連絡先は報告やGitに保存しない。

## 実行

既に構築した検索ディレクトリを指す `$SEARCH` を利用する。新しいシェルで変数が失われた場合は、実際のディレクトリを指定する。入力のSQLiteと生報告SHAは#434の記録と一致必須。読み取り専用で開き、処理後に再照合する。空き容量最低1GiB。

```bash
git switch main
git pull --ff-only
git status --short
printf '%s\n' "$SEARCH"
PILOT="$HOME/keihan-tag-geodata/wikidata-pilot-$(date -u +%Y%m%dT%H%M%SZ)"
read -r -p 'Wikidata contact (email or Wikimedia user page URL): ' WIKIDATA_CONTACT
export KEIHAN_WIKIDATA_USER_AGENT="KeihanTagLab/0.1 ($WIKIDATA_CONTACT)"
unset WIKIDATA_CONTACT
python3 -B experiments/phase5-geodata/wikidata-pilot.py "$SEARCH" "$PILOT" --fetch-pilot
unset KEIHAN_WIKIDATA_USER_AGENT
cat "$PILOT/pilot-report.json"
du -h "$PILOT"/*
```

通信なしで計画のみ作るなら新規出力先を使用し、`--fetch-pilot` を外す。APIの生応答は別のCC0構造化データ候補として保存し、SHA、取得時刻、応答容量、要求QIDと応答ID、版、欠落・不一致・未解決を記録する。生応答には外部リンクや人物情報等が含まれ得るため、Gitに追加しない。報告も必要な集計のみ共有してよい。QIDの一致、存在、版は属性・実体・撮影可否の証明ではない。画像・外部リンク先は取得しない。OSMと統合済みDBを作らない。全件取得や途中再開は今回の試作対象外であり、失敗した出力を削除せず原因を確認する。

CIでは合成応答・バッチ計画・再試行上限だけを検査し通信しない。実応答・処理性能・利用条件を確認後に全件取得や属性抽出の方式を別途レビューする。

## 通信失敗時

各試行のHTTP終了値、APIエラー種別、DNS/TLS/接続失敗の分類と再試行待機秒数を標準エラーへ出力する。連絡先、ヘッダ、例外原文、応答本文は診断に出さない。アクセス制限・maxlagでは待機指定を守り、上限に達した場合は停止する。失敗したディレクトリを保全し、次の実行には新規出力先を指定する。入力DBの再構築は不要。通信失敗の原因が不明な場合は少量の接続検査を先行し、繰り返し実行しない。実データ通信の成功は未確認。
