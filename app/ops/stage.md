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

`backup` は毎回新しいディレクトリへ `pg_dump` のアーカイブとSHA-256の照合値を保存する。同じPostgreSQLイメージでネットワークなしの使い捨てコンテナを作り、復元して版5と部屋ごとの照合値、操作列、共有の版、停止と準備の整合を確認する。復元先には外部に公開するポートはなく、既存のセッションを有効にしない。成功時だけ `verified` に採取時刻を残す。試験用の一時DB領域は512MiBまで。中断時には未検証のディレクトリが残ることがある。

- `bash ops/stage.sh verify /absolute/path/to/snapshot` で、保管した1件を再検査する。起動済みの検証環境で、信頼する自分のダンプだけを指定する。確認先のDBは終了時に破棄し、稼働中のDBを上書きしない。復元の訓練には新しい環境を上記の手順で用意し、保管済みの1件を所有者専用のディレクトリに戻してこの操作を行う。
- `health` はHTTPS経由で生存確認とDB接続を含む準備状態を調べる。`check` は最新の検証済みバックアップの照合値と経過時間も確認する。失敗、検証済みの記録なし、24時間超過、未来の時刻は終了コードが0以外になる。24時間は試験用の仮値。監視・バックアップは手動実行で、定期実行と外部通知は設定していない。
- 継続運用前に時刻同期、CPU、メモリ、空き容量、証明書、接続数、バックアップ失敗の監視と通知をVPSの外からも行う。ダンプには認証に関連する記録と操作履歴を含む。保管先を暗号化し、アクセスと保管期限を制限する。別ホストへの退避は未設定。同じ場所の照合値だけではダンプごとの置換や巻き戻しを検出できない。

## 更新と切り戻し

更新前に操作を止めてバックアップを検証し、コミット、DB版と `docker compose -p keihan-stage -f compose.yaml -f ops/stage.yaml images` の結果を控える。`bash ops/stage.sh down` でボリュームを残して停止し、変更を確認した版で `up` と `check` を実行する。失敗時は進行を止めたままにする。DB互換性を確認した場合だけ元の版で起動する。異なる版の復元は別環境で試し、古い部屋やセッションを再開しない。データの移行や公開の判断は別途行う。

## 再現試験

ホストにもNode.js 22.14以降を用意する。8443が空いた専用環境で `bash ops/stage-test.sh` を実行する。新しい一時プロジェクトでTLS、Cookie、Origin、SSE、停止済みの操作列の復元、バックアップの欠落・期限超過・破損を検査し、終了時にその環境のデータを削除する。
