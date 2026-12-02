# 得点候補の限定交互作用確認（未採用、#16）

#63の提案格子を固定: p=.25/.75、a=.25/.75、B=18/19/21、S1_H2/S4_H3、lossy/sticky、sum/role50/extra25、D016。144条件。pは各イニング初期強機会、aは#60の成功率変換、他は#62の定義を保持。探索格子であり実地推定ではない。基準はoriginal/wait、同じ144条件をwithdraw優先・commonMiss/commonWait（wait/withdraw各）で再計算し、同値方策の一例間の感度と共通遷移条件を区別する（計864条件）。同値方策全体の範囲ではない。

#47由来の別の値専用後退帰納を用い、基準original/wait全144条件の5制約（noWait/noWithdraw/noDelay/noYield/standardOnly）を片側A・B・双方に適用。無制約効用一致、初回交換、単調性を確認。片側防衛損失はV−V_A制約 / V_B制約−V、双方制約差はV_both−V。安全離脱と競技withdrawは別。局所改善幅とは別指標。eps=1e-9、tol=1e-7。CLI: `node experiments/scoring-interaction-confirmation/run.mjs original wait on`。他の条件は mode/tie と on/off を指定。全行はCLIで再生成。比較結果と未達ゲートは別記。正式採用なし。
