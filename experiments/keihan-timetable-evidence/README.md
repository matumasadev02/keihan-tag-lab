# 京阪時刻表：同一原本からの証跡生成（#39）

固定基準 main `174622d601a528dcfff0f34f00ff6bc8b2beb6d8`、#199再レビューの原典ハッシュを利用。正式データ・compiler・ゲームルールを変更しない。

## 2026-12-08 再取得経路の差

[公式上り](https://www.keihan.co.jp/traffic/time-fare/pdf/time01-1.pdf)・[公式下り](https://www.keihan.co.jp/traffic/time-fare/pdf/time01-2.pdf) をWeb取得。抽出テキストの先頭は上下とも2026年8月24日変更だが、WebのPDFページ画像（6ページ目）は上下とも2025年10月14日〜10月24日を表示し、快速急行の列が見えない。Web経由では原本バイト列・ハッシュを取得できず、画像と抽出テキストが同じ版とは判定できない。#199の[直接取得した原本の再レビュー](https://github.com/matumasadev02/keihan-tag-lab/pull/199#pullrequestreview-6234561064)とは別経路の観測であり、同レビューのSHA-256一致を否定しない。ローカル環境からの直接取得はDNS解決失敗。個別時刻・停車列の新規転記はなし。

## 原本取得と証跡生成

Node.js 22 と Poppler の pdftotext / pdftoppm を PATH に用意。公式URLから直接取得した上下PDFを、取得日時・URLとともにローカルに保存する。リポジトリ外の新規出力ディレクトリを指定する（親ディレクトリは存在する必要あり）。

```sh
node experiments/keihan-timetable-evidence/capture.mjs up /path/to/up.pdf /path/to/new-up-output
node experiments/keihan-timetable-evidence/capture.mjs down /path/to/down.pdf /path/to/new-down-output
```

#199の候補JSONに記録済みの方向別ハッシュと一致しない原本は拒否し、証跡を生成しない。一致時には読み込んだバイトを新規ディレクトリ内の source.pdf に保存し、そこから同じ6ページ目のテキストとPNGを生成し、原本・生成物ハッシュをmanifestに記録する。sourceは照合対象の公式URLであり、スクリプトがダウンロード元や取得時刻を認証するものではない。既存ディレクトリへの上書き不可。Poppler失敗時に途中ファイルが残りうるが、成功manifestは生成しない。将来版のハッシュ不一致は新規原本調査として記録し、無断で固定値を変更しない。

この処理は人による画像の版・種別照合を代替しない。manifestのvisualVersionVerifiedとindividualTripsVerifiedは常にfalse。画像とテキストを目視照合し、変更日・方向・曜日・種別・列番号と着発の意味を確認後、個別便の代表サンプルを別PRで記録する。PDF原本・画像・全時刻表は本PRにコミットしない。

## 合成PDFによる動作確認

テスト用に6ページの合成PDFを用意する（各ページに fixture page 1〜6 と記載）。例えばPythonのreportlabを利用：

```python
from reportlab.pdfgen import canvas
p = canvas.Canvas("fixture.pdf")
for i in range(1, 7):
    p.drawString(30, 700, f"fixture page {i}")
    p.showPage()
p.save()
```

```sh
node experiments/keihan-timetable-evidence/test-capture.mjs fixture.pdf
```

Linux / Node 22.16.0 / Poppler環境で同等のインライン検証を実行し、ハッシュ不一致拒否、同一原本からの6ページ目抽出・描画とmanifest、既存出力拒否の3チェックが成功。固定ハッシュのCLIでも合成PDF拒否・出力なしを確認。追加したテストファイルそのものの再実行、Windows、実PDF、CIは独立レビュー対象。実時刻・個別便・方向別発着位相は未確認。#39 Open。
