# 徒歩網の接続構造の試作

#412 F5。固定中間DBのhighway付きwayを全件分類し、限定した種類・タグ条件から無向の接続候補を別SQLiteへ格納する。明示foot指定と既定値を仮定する候補を区別し、通行不可・不明、条件付き・方向指定、橋・トンネル・階層・面などを保守的に除外する。候補way内の連続nodeを辺とし、境界外の端点、欠落、制限等のタグがある端点、長さ0の辺は採用しない。同じnode IDだけが接続を作る。座標が一致する異なるnodeや線の交差から接続を作らない。球面距離を辺の参考値として保持し、連結成分の大きさを計測する。

これは徒歩通行の法的・現地確認ではない。タグ判定は実験用の狭い範囲であり、道路種別ごとの既定通行、交差点、安全な横断、通行制限relation、駅の改札・立体構造、階段や勾配、時間条件を網羅しない。実際に歩ける経路の探索、所要時間、駅・POIへの接続、発令可否は後続とする。全辺missionEligible false。固定入力SHA・版・ODbL出典を保持し、入力DBを変更しない。

## 実行（独立レビュー・マージ後）

```bash
git switch main
git pull --ff-only
git status --short
STAGING="$HOME/keihan-tag-geodata/staging-20261211T074611Z"
FOOT="$HOME/keihan-tag-geodata/foot-topology-$(date -u +%Y%m%dT%H%M%SZ)"
python3 -B experiments/phase5-geodata/foot-topology.py "$STAGING" "$FOOT"
cat "$FOOT/foot-topology-report.json"
du -h "$FOOT"/*
```

通信・追加パッケージ不要。空き容量2GiB以上。合成試験でタグ除外、端点制限、欠落、境界外、座標一致の非接続、連結成分を確認する。実データの件数・時間・メモリは未計測。正式規則・固定59駅は変更しない。
