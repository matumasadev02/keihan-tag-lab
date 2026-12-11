# 研究用地理データ閲覧CLI

#412 F3/F4。先に#504を統合する。配布済みの閲覧サンプルを固定実測記録に依存するリポジトリ内CLIとして整備する。固定SHAでホーム下のデータを探す。SQLiteは読み取り専用、通信なし。点の駅周辺検索、点と境界内面のタグ・名称・分類・描写対象・記念対象検索、QID詳細、未取得境界、保存先一覧をJSONで表示する。型付きIDを維持し、面は外接矩形のみ、距離は点の球面距離のみ。分類はP31一段とP279最大8段。点・面のタグのQIDをそのまま利用し、名寄せ確定や駅所属・通行判断は行わない。検索結果の順はnearが距離とID、findが点のID順、次いで面の型とID順。上限は返却行数のみで全一致数も集計する。正式規則変更なし。

## 使い方（#504と本PRの統合後）

```bash
git switch main
git pull --ff-only
python3 -B experiments/phase5-geodata/geodata-inspect.py summary
python3 -B experiments/phase5-geodata/geodata-inspect.py near --station jr_kyoto --radius 1000 --limit 10
python3 -B experiments/phase5-geodata/geodata-inspect.py find --keyword 龍馬
python3 -B experiments/phase5-geodata/geodata-inspect.py find --class-name 芸術作品 --limit 20
python3 -B experiments/phase5-geodata/geodata-inspect.py frontier --limit 20
```

別の保存先はサブコマンドの前に --root /absolute/path を指定。実データ検索未実施。合成試験は距離、分類階層、描写対象、返却上限と型付きIDを確認する。将来の地図付き閲覧画面でも同じ検索処理を利用する案。地理・意味属性はODbL由来データとCC0の出典を維持し、公開配布の可否は別途検討する。原本・加工DBはGitへ入れず、WSLと非公開の外部保存先で保持する。
