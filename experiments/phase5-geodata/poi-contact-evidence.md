# 固定45地物の接続根拠比較

#412 F5/F6。固定実測報告のSHAと9入力SHAを照合し、A同一頂点・B直接way/relation memberと隣接頂点・C半径100m内の既存頂点（最大3近接例）を区別する。Cは障害物未評価で、接続辺を生成しない。Bも通行根拠ではなく、最大20例と全件数を保持。44未試行を未知とする。実DB未実行。正式規則変更なし。

`python3 -B experiments/phase5-geodata/poi-contact-evidence.py "$INPUT/adjacent-hint-research-only-result.json" "$RESULT/poi-contact-evidence.json"`
