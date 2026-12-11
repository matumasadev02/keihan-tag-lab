# Phase 5 notebook execution

These three standalone notebooks are wrappers around the existing reviewed Node.js commands. They contain no simulation logic or new statistical formulas. The final evaluation remains locked. Lane F is out of scope.

| Notebook | Purpose | Default workers |
|---|---|---:|
| phase5_prediction_budget.ipynb | Reproduce the 16-case budget comparison at 7fa622e | 1 |
| phase5_development.ipynb | Run 64 groups / 256 trials | 2 |
| phase5_analysis.ipynb | Collect, analyze and display existing development results | none |

Development and analysis default to the independently reviewed and merged development configuration commit (#516): 0711d6176c80f8b4fa0470d671a0366110e26d21. Use exactly the same commit and experiment name in both notebooks. Do not use a moving branch name. Environment variables KEIHAN_COMMIT, KEIHAN_EXPERIMENT, KEIHAN_WORKERS and KEIHAN_AUTO_MOUNT can also be set in the runtime before execution. Never embed credentials in the notebook. Private repository access requires Git credentials already configured inside the runtime; CLI sign-in is not GitHub authentication. A failed clone should be resolved by authenticating or preparing the exact clean checkout in the documented /content/keihan-tag-lab-SHA path.

Browser: open the notebook in Colab, select CPU, edit the configuration cell, run all, grant Drive access if needed. CLI: install the official google-colab-cli, create a CPU session, mount Drive interactively, configure Git authentication if required and execute the locally edited notebook:

```sh
colab new -s keihan
colab drivemount -s keihan
colab exec -s keihan -f notebooks/phase5_development.ipynb
colab exec -s keihan -f notebooks/phase5_analysis.ipynb
colab stop -s keihan
```

CLI commands: https://github.com/googlecolab/google-colab-cli . Drive mount needs user authorization. An existing mount is reused. Set KEIHAN_AUTO_MOUNT=0 in the runtime to require a prior mount. Edit a local copy of the notebook if running via CLI; local shell environment variables are not assumed to be forwarded.

The fixed SHA is checked out into its own directory, then the existing preflight verifies Node v22.14.0 and the persistent output directory. Results live under /content/drive/MyDrive/keihan-tag-results/EXPERIMENT_NAME/records; reports use the sibling reports directory, so the collector never encounters unrelated JSON. A completed development group contains all four policies. A budget case runs in its own Node process. The default one-worker budget run avoids CPU contention when comparing timings; concurrent measurements must be labeled separately and are not isolated timing benchmarks. The development workers are bounded by available CPU affinity. Progress is updated when a case or complete group is saved. Each task uses a disjoint index; restart with identical commit, settings and output directory to resume. A partially executed group is rerun as a whole.

Use one runtime per output directory (not a distributed lock service). A directory lock blocks overlapping notebook writers in the same mounted filesystem; after a hard runtime shutdown it may remain. Only remove records/.notebook-writer manually after confirming no old process or session is still running. Do not use raw shell runners concurrently against the same directory. Do not move previous flat result directories into a different experiment's records folder. If provenance differs, start a new directory. A completed group means stored results, not necessarily four normal outcomes; the existing collector and statistical gate distinguish missing and abnormal outcomes.

The analysis notebook never calls a match runner. It uses the existing seeded statistical code, writes JSON and shows descriptive summaries and paired intervals; incomplete pooled inference remains gated. No formal adoption decision is made.

The common helper is embedded verbatim in each notebook so a CLI upload of a single ipynb works. When changing phase5_common.py, synchronize the second code cell of all three notebooks. The offline test checks Python syntax, embedding, locks, atomic writes, worker failure, resumption and provenance. Run:

```sh
python3 -B notebooks/test_phase5_common.py
node experiments/phase5-design/notebook-orchestration.test.mjs
```

These tests use mocked execution, not a real Colab runtime or Drive. No 256-trial execution is part of CI. The notebook outputs must remain cleared in Git.
