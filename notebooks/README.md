# Phase 5 notebook execution

These four standalone notebooks are wrappers around the existing reviewed Node.js commands. They contain no simulation logic or new statistical formulas. The final evaluation remains locked. Lane F is out of scope.

| Notebook | Purpose | Default workers |
|---|---|---:|
| phase5_prediction_budget.ipynb | Reproduce the 16-case budget comparison at 7fa622e | 1 |
| phase5_development.ipynb | Run 64 groups / 256 trials | 2 |
| phase5_analysis.ipynb | Collect, analyze and display existing development results | none |
| phase5_balanced_development.ipynb | Run the 320-match and 768-check follow-up at fb343d9 | 2 |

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

The common helper is embedded verbatim in each notebook so a CLI upload of a single ipynb works. When changing phase5_common.py, synchronize the second code cell of all four notebooks. The offline test checks Python syntax, embedding, locks, atomic writes, worker failure, resumption and provenance. Run:

```sh
python3 -m pip install nbformat==5.10.4
python3 -B notebooks/test_phase5_common.py
node experiments/phase5-design/notebook-orchestration.test.mjs
```

These tests use mocked execution, not a real Colab runtime or Drive. No 256-trial execution is part of CI. The notebook outputs must remain cleared in Git.

## Notebook format and Windows PowerShell

All four tracked notebooks use nbformat 4.5, stable unique cell IDs, cleared outputs and reviewed immutable default commits. The balanced development notebook is pinned to `fb343d9fb1e4a789e227ef841dceafd12ba6842a`; the first development and analysis notebooks retain their earlier commit to preserve result provenance. Do not replace the existing default pins with the latest main.

PowerShell (after ensuring no local edits would be overwritten):

```powershell
$env:PYTHONUTF8 = "1"
$env:PYTHONIOENCODING = "utf-8"
chcp 65001
colab sessions
# Create and mount only if the named session is absent or unmounted.
colab new -s keihan
colab drivemount -s keihan
colab exec -s keihan --timeout 600 -f notebooks/phase5_balanced_development.ipynb
```

WSL/Linux:

```bash
colab sessions
# Create and mount only when necessary.
colab new -s keihan
colab drivemount -s keihan
colab exec -s keihan --timeout 600 -f notebooks/phase5_balanced_development.ipynb
```

The timeout is for kernel message silence; preparation can also be quiet. After a disconnect check the browser runtime before rerunning; never remove a writer lock while a previous worker is active. A local output notebook is not a source notebook. Do not commit it or runtime authentication values. A Windows CP932 logging failure does not by itself indicate a simulation failure. Schema validation in CI checks nbformat itself; Windows/Colab runtime compatibility still needs a real run.

## Writer lock and report readback (review pending)

The lock contains a unique owner marker. Missing or changed ownership at cleanup is an error, even if all groups were saved. Do not suppress it or delete another writer's marker. If cleanup also fails during a worker error, the original exception is retained with a diagnostic note (Python 3.11+). A report is read back byte-for-byte after replacement; this checks the current mount view, not remote synchronization. If initialization or cleanup fails, stop the runtime, establish that no previous process/session is active, inspect the directory and verify provenance/group counts and both reports before any manual recovery. A missing lock does not prove that no writer is active. Do not automatically rerun or unlock. This does not establish the cause of the prior Drive disappearance or cross-runtime exclusion. Verify on a fresh development-only directory before final evaluation.
