## 2026-12-22 ✅ The drawing jobs' files are kept in the private record repo

**The rule:** the ledger of paid jobs, the job specs, the account pool, the night's queue and log, who may pick, and the picks that closed are in `jobs/` there. The code that runs them stays public and finds them through `tools/src/art/jobs-home.ts`.
**Without the private repo** the same names are read in `.scratch/art-jobs/`; a sample of the pool and the queue is in `tools/test/fixtures/pixellab/`.
**The night** opens no pull request any more: its log line and rows are saved in the record. A piece the kit already holds is passed over as it runs, where a test on the public queue said so before.
**A kit sprite's `source`** may still name a spec that moved: the name stands, the file is in the record.
**Retry when:** a check needs a number from the ledger: publish the number, not the row.
**Model:** Claude Opus 5.6.
