# Webアプリの開発環境（Phase 6-1）

[先行整備 #656](https://github.com/matumasadev02/keihan-tag-lab/issues/656) と [構成案](../research/2026-12-26-phase6-0-vps-web.md) に基づくローカル試作。Node.js 22・TypeScript・Fastify と PostgreSQL 17 の起動、DBの初期化と再実行、停止・復帰を検査する。画面、入室、対戦、位置情報、実配信は未実装。外部公開や本番運用には使わない。

## 起動

Linux、Docker Engine、Docker Compose v2.40.3、Bash、OpenSSL、curlで確認。以下はリポジトリのルートから始める。

```sh
cd app
bash init-env.sh
docker compose up -d --build --wait --wait-timeout 120
curl -fsS http://127.0.0.1:3100/health/live
curl -fsS http://127.0.0.1:3100/health/ready
docker compose down
```

初回だけ `bash init-env.sh` で2種類のパスワードを `.env` に作る。既存ファイルは上書きしない。以後は同じファイルとDBボリュームで起動する。ポートが競合したら `.env` に `LAB_PORT=3101` のように追記して接続先も合わせる。Composeのプロジェクト名が同一の環境はDBを共有する。別の作業用ディレクトリでは `docker compose -p labtwo` のように固有の名前を使い、以降も同じ名前を指定する。

- APIはホストのループバックだけに公開する。DBのポートは公開しない。DB所有者が `db/upgrade.sql` を実行し、成功後にAPIを起動する。APIは専用のログインで版の表だけを読み取る。
- `/health/live` はAPIが応答できれば200。`/health/ready` はスキーマ版1を読めれば200、DB切断・版違いなら503。接続情報やエラー詳細は応答に含めない。
- `.env` はGitとビルド対象から除外する。Composeの環境変数はDocker管理者には見える。設定の出力やDBのダンプを公開しない。初期化後にファイルだけを書き換えても既存のDBパスワードは変わらない。

## 確認

```sh
# app/ で実行。Dockerを使う場合はホストにNode.jsは不要
bash smoke.sh

# Node.js 22 で単体テストだけを実行する場合
npm ci --ignore-scripts
npm test
```

`smoke.sh` は毎回別の一時プロジェクトと空のボリュームを作り、終了時にその環境だけを削除する。ビルド中に型とAPI応答を検査する。DB初期化の再実行、APIの更新権限がないこと、想定外の版の拒否、DB停止時と再起動後の応答を確認する。意図的に版2を入れる試験では、psqlの終了コード3と版違いのエラーを照合し、`Unexpected schema version rejected` と表示する。最後の `ready 200` とスクリプトの終了コード0を確認する。

## 更新と切り戻し

初版のSQLは版1を作成する。同じ版で再実行しても既存の版を上書きせず、未知の版はトランザクション全体を取り消す。試験では版の値だけを変え、将来のスキーマ変更は模擬しない。

更新前にDBの書き込みを止め、`umask 077` を設定し、`docker compose exec -T db pg_dump -U postgres -Fc lab > lab-before.dump` で専用の保管先に保存する。既存ファイル名を再利用しない。互換性を確認した版への切り戻しは、同じプロジェクトで `docker compose down` 後、以前のコードと同じ設定で再ビルドする。通常の停止ではボリュームを残す。版が合わない場合は上書きを避け、別環境で復元と整合性を確認してから切り替える。実際のスキーマ更新やVPS全損時の復旧は未検証。
