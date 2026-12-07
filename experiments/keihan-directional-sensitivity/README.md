# 京阪方向別所要時間感度（未採用、#39）

#127の二次資料による発→着時分はE2の中間駅発→発値とは厳密には異なるため、数値の採用ではなく比較候補とする。baseline/rapid3（快速急行両方向4→3分）/directional（さらに特急京橋→天満橋のみ4→3分）。各変更を別グラフで生成し、方向単位で全便を選択する。既存E2・グラフ・E3保存値は不変。位相・始発時刻・停車余裕固定、horizon末尾の切断も再生成。便数差は生じ得る。短縮で乗換時刻も変化するので最早到着が必ず改善するとは限らない。

`node experiments/keihan-directional-sensitivity/run.mjs directional ALL 0 58` で固定startTime3600の全3422順序ペアをスライス比較。実行例の全件は未実行。

## V8事前確認（Node CLI未実行）
固定seed 20261202・既存グラフ。方向別区間値、manifest件数、12代表クエリの結果（秒、配列順baseline/rapid3/directional）を保存。位相一致: true。

```json
{
  "evidence": [
    {
      "variant": "baseline",
      "counts": {
        "services": 21,
        "directions": 42,
        "candidates": 1176,
        "trips": 1165,
        "clipped": 68,
        "dropped": 11,
        "walkLinks": 42
      },
      "segments": [
        {
          "grade": "rapid_express",
          "fromStationId": "kh_kyobashi",
          "toStationId": "kh_temmabashi",
          "line": "kh_main",
          "travelSeconds": 240
        },
        {
          "grade": "rapid_express",
          "fromStationId": "kh_temmabashi",
          "toStationId": "kh_kyobashi",
          "line": "kh_main",
          "travelSeconds": 240
        },
        {
          "grade": "express",
          "fromStationId": "kh_kyobashi",
          "toStationId": "kh_temmabashi",
          "line": "kh_main",
          "travelSeconds": 240
        },
        {
          "grade": "express",
          "fromStationId": "kh_temmabashi",
          "toStationId": "kh_kyobashi",
          "line": "kh_main",
          "travelSeconds": 240
        }
      ]
    },
    {
      "variant": "rapid3",
      "counts": {
        "services": 21,
        "directions": 42,
        "candidates": 1176,
        "trips": 1165,
        "clipped": 68,
        "dropped": 11,
        "walkLinks": 42
      },
      "segments": [
        {
          "grade": "rapid_express",
          "fromStationId": "kh_kyobashi",
          "toStationId": "kh_temmabashi",
          "line": "kh_main",
          "travelSeconds": 180
        },
        {
          "grade": "rapid_express",
          "fromStationId": "kh_temmabashi",
          "toStationId": "kh_kyobashi",
          "line": "kh_main",
          "travelSeconds": 180
        },
        {
          "grade": "express",
          "fromStationId": "kh_kyobashi",
          "toStationId": "kh_temmabashi",
          "line": "kh_main",
          "travelSeconds": 240
        },
        {
          "grade": "express",
          "fromStationId": "kh_temmabashi",
          "toStationId": "kh_kyobashi",
          "line": "kh_main",
          "travelSeconds": 240
        }
      ]
    },
    {
      "variant": "directional",
      "counts": {
        "services": 21,
        "directions": 42,
        "candidates": 1176,
        "trips": 1165,
        "clipped": 68,
        "dropped": 11,
        "walkLinks": 42
      },
      "segments": [
        {
          "grade": "rapid_express",
          "fromStationId": "kh_kyobashi",
          "toStationId": "kh_temmabashi",
          "line": "kh_main",
          "travelSeconds": 180
        },
        {
          "grade": "rapid_express",
          "fromStationId": "kh_temmabashi",
          "toStationId": "kh_kyobashi",
          "line": "kh_main",
          "travelSeconds": 180
        },
        {
          "grade": "express",
          "fromStationId": "kh_kyobashi",
          "toStationId": "kh_temmabashi",
          "line": "kh_main",
          "travelSeconds": 180
        },
        {
          "grade": "express",
          "fromStationId": "kh_temmabashi",
          "toStationId": "kh_kyobashi",
          "line": "kh_main",
          "travelSeconds": 240
        }
      ]
    }
  ],
  "results": [
    {
      "origin": "kh_temmabashi",
      "destination": "kh_kyobashi",
      "startTime": 3600,
      "elapsed": [
        261,
        261,
        261
      ]
    },
    {
      "origin": "kh_temmabashi",
      "destination": "kh_kyobashi",
      "startTime": 3900,
      "elapsed": [
        450,
        390,
        390
      ]
    },
    {
      "origin": "kh_temmabashi",
      "destination": "kh_kyobashi",
      "startTime": 4200,
      "elapsed": [
        381,
        381,
        381
      ]
    },
    {
      "origin": "kh_kyobashi",
      "destination": "kh_temmabashi",
      "startTime": 3600,
      "elapsed": [
        722,
        685,
        662
      ]
    },
    {
      "origin": "kh_kyobashi",
      "destination": "kh_temmabashi",
      "startTime": 3900,
      "elapsed": [
        422,
        385,
        362
      ]
    },
    {
      "origin": "kh_kyobashi",
      "destination": "kh_temmabashi",
      "startTime": 4200,
      "elapsed": [
        273,
        273,
        273
      ]
    },
    {
      "origin": "kh_yodoyabashi",
      "destination": "kh_demachiyanagi",
      "startTime": 3600,
      "elapsed": [
        3821,
        3821,
        3821
      ]
    },
    {
      "origin": "kh_yodoyabashi",
      "destination": "kh_demachiyanagi",
      "startTime": 3900,
      "elapsed": [
        3521,
        3521,
        3521
      ]
    },
    {
      "origin": "kh_yodoyabashi",
      "destination": "kh_demachiyanagi",
      "startTime": 4200,
      "elapsed": [
        3941,
        3941,
        3941
      ]
    },
    {
      "origin": "kh_demachiyanagi",
      "destination": "kh_yodoyabashi",
      "startTime": 3600,
      "elapsed": [
        3862,
        3862,
        3802
      ]
    },
    {
      "origin": "kh_demachiyanagi",
      "destination": "kh_yodoyabashi",
      "startTime": 3900,
      "elapsed": [
        3562,
        3562,
        3502
      ]
    },
    {
      "origin": "kh_demachiyanagi",
      "destination": "kh_yodoyabashi",
      "startTime": 4200,
      "elapsed": [
        3982,
        3982,
        3922
      ]
    }
  ]
}
```
独立レビューで方向選択、tripMetadata対応、horizon端、Node回帰、数値と時分定義を確認。公式時刻表版不一致、全区間照合は未解消。
