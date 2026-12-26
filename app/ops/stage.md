# VPSでの非公開の配備・復元試験

[先行整備 #656](https://github.com/matumasadev02/keihan-tag-lab/issues/656) の試作。検証用のデータと管理者だけで使う。実位置や本番データは入れない。既存の画面は準備まで。外部公開、実機での安全確認、VPS全損時の復旧は別途検証する。

## 新しい環境

Linux、Docker Engine、Docker Compose v2.40.3、Bash、curl、OpenSSL、GNU coreutilsを使う。ループバックへの公開を保つためDocker Engineは28以降を使う。Docker管理者は環境変数やDBを読める。作業するアカウント、ホスト、イメージ、バックアップの出所を確認する。

リポジトリの専用の作業ディレクトリで対象コミットを確認し、以下を実行する。既存環境から開発用の設定やDBをコピーしない。

```sh
git rev-parse HEAD
cd app
bash init-env.sh
install -d -m 700 "$HOME/keihan-stage-backups"
bash ops/stage.sh up
bash ops/stage.sh health
bash ops/stage.sh backup "$HOME/keihan-stage-backups"
bash ops/stage.sh check "$HOME/keihan-stage-backups"
```

- 初回の `init-env.sh` だけで専用のパスワードを作る。以後は同じ `.env` を使う。プロジェクト名は `keihan-stage`。通常の開発環境とはボリュームを分ける。シェルのトレースや設定の一括出力を避ける。
- Caddyが `127.0.0.1:8443` のみを受け付け、内部のAPIへ転送する。APIとDBはホストにポートを公開しない。管理用SSHの接続元を制限し、8443・3100・5432は外部に開けない。Dockerのネットワークにほかのサービスを参加させない。
- リモートの確認には手元で `ssh -N -L 127.0.0.1:8443:127.0.0.1:8443 USER@HOST` を実行して、`https://localhost:8443` を使う。検証用CAの公開証明書はVPSの `app/` で `docker compose -p keihan-stage -f compose.yaml -f ops/stage.yaml exec -T proxy cat /data/caddy/pki/authorities/local/root.crt` を実行してSSH経由で取得し、検査用のcurlにだけ `--cacert` で指定する。秘密鍵は持ち出さない。ポートが競合したら既存サービスを止めず、別環境を使う。
- 試験用APIはCookieにSecureを付け、Hostを固定し、POSTのOriginがある場合はHTTPSの同一オリジンだけを許可する。プロキシの転送元ヘッダーは認証に使わない。参加回数制限はこの構成では全員で共有する。

## バックアップと監視

`backup` は毎回新しいディレクトリを作る。PostgreSQLの読み取り専用トランザクションで保存時点を固定し、`pg_export_snapshot()` と `pg_dump --snapshot` を使う。操作が届いても[照合用の集計](inventory.sql)とダンプは同じ時点を参照する。保存開始後に受理した操作は含まれないことがある。

| ファイル | 内容 |
| --- | --- |
| `lab.dump` | PostgreSQLのアーカイブ。認証に関する記録や操作履歴を含む |
| `inventory` | 部屋数、対戦数、停止した部屋数、受理した操作数、内容の照合値を縦線で区切った1行 |
| `sha256` | 形式を示す `v2` と上の2ファイルそれぞれのSHA-256 |
| `verified` | 復元と検査に成功したときだけ残す保存開始時刻（Unix秒）と、その時刻と `sha256` の内容をまとめた照合値 |

操作数は4駅の移動記録と59駅の操作表の行数の合計。片方だけの提出も1件として数える。部屋と操作の全列から行ごとに照合値を作り、部屋ID・操作順で並べてまとめる。同じ件数での内容の違いも調べる。個々の操作やセッションの値を集計結果に出さない。過去に消した部屋や保存後に失われた操作の数は分からない。

- `bash ops/stage.sh verify /absolute/path/to/snapshot` は稼働中の検証環境からDBとAPIのイメージIDを取得して再検査する。復元先のデータは稼働中のサービスへ渡さない。
- `health` はHTTPS経由で生存確認とDB接続を含む準備状態を調べる。`check` は最新の検証済みバックアップのファイル照合と経過時間も確認する。検証済み記録なし、破損、24時間超過、未来の時刻は失敗。別の保存先の `verified` を取り違えた場合も失敗する。24時間は仮値。旧形式から更新したら新しく `backup` を実行する。
- 暗号化した別の保管先と保存期限を用意し、鍵は分けて管理する。同じ場所の照合値では一式の置換や巻き戻しを検出できない。出所と最新の保存時刻を別に確認する。定期実行、暗号化、別ホストへの転送、外部からの監視と通知は未設定。継続運用前には時刻同期、CPU、メモリ、空き容量、証明書、接続数も確認する。

## 元のDBとAPIがない場合の復元検査

[#688](https://github.com/matumasadev02/keihan-tag-lab/issues/688) の試験。管理者が信頼できる試験用アーカイブだけを使う。復元するSQLはDB管理者の権限で動く。元の試合や通知は再開しない。実際に別のVPSに移る際はホストやイメージの準備、保管先からの取得時間も別に記録する。

1. 稼働中に採取時のコミットと下記のイメージIDを控える。標準のプロジェクト名を使用した例。2つのイメージを `docker image save` などで別途保管し、照合に使うIDは信頼できる記録から取得する。ダンプに含まれる値から実行するイメージを選ばない。

   ```sh
   cd app
   git rev-parse HEAD
   for service in db api; do
     id=$(docker compose -p keihan-stage -f compose.yaml -f ops/stage.yaml ps -q "$service")
     docker inspect -f '{{.Image}}' "$id"
   done
   ```

2. 隔離したLinux環境に同じ版の `app/ops/` とDocker Engineを用意する。必要なら `docker image load` でイメージを戻す。復元先の所有者専用ディレクトリ（0700）に上記ファイル（0600）を置く。`verified` は復元検査には不要。保存ディレクトリは `app/` の外に置く。
3. `app/` から次を実行する。変数には保存先の絶対パス、DBとAPIの完全なイメージID（`sha256:` と64桁）をそれぞれ設定しておく。Composeの起動、元のパスワード、Node.jsのホストへの導入は不要。

   ```sh
   bash ops/recovery.sh verify "$SNAPSHOT" "$DB_IMAGE_ID" "$API_IMAGE_ID"
   ```

4. 終了コード0、部屋数・対戦数・停止数・操作数と `Isolated restore OK` を確認する。復元はネットワークなしの使い捨てDBで行う。データ領域はメモリ上の512 MiBまで。DB版6を確認して再集計し、読み取り専用の別コンテナで履歴、版、停止、準備状態を検査する。公開ポート、共有ボリューム、既存サービスへの接続は使わない。異常終了時は残った試験用コンテナや未検証の保存先を確認する。検査に失敗した場合は進行を止めたまま原因を調べる。
5. `legacy` もDB版6に限る。#677 当初のDB版5は対象外。DB版6の旧形式（`sha256` にダンプの照合値だけがあり、`inventory` がない）と別の記録から確認できた場合だけ、上の `verify` を `legacy` に替える。旧形式でも操作履歴を再生するが、保存元との件数・内容の照合はできない。新形式の欠落を旧形式として扱わない。

## 更新と切り戻し

更新前に操作を止めてバックアップを検証し、コミット、DB版と `docker compose -p keihan-stage -f compose.yaml -f ops/stage.yaml images` の結果を控える。`bash ops/stage.sh down` でボリュームを残して停止し、変更を確認した版で `up` と `check` を実行する。失敗時は進行を止めたままにする。DB互換性を確認した場合だけ元の版で起動する。異なる版の復元は別環境で試し、古い部屋やセッションを再開しない。データの移行や公開の判断は別途行う。

## 再現試験

ホストにもNode.js 22.14以降を用意する。8443が空いた専用環境で `bash ops/stage-test.sh` を実行する。新しい一時プロジェクトでTLS、Cookie、Origin、SSE、停止済みの操作列の復元、バックアップの欠落・期限超過・破損を検査する。続いて元の一時環境とボリュームを削除し、保管したコピーだけで復元にかかった秒数を測る。件数差、同数での内容差、集計の欠落・リンクを拒否し、旧形式は明示したときだけ検査できることも確認する。
