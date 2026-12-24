## 2026-12-24 ✅ A push to develop whose tree a pull request already proved does not run CI again

- Tried: every landing ran CI twice, on its pull request and on the push to `develop`: about 24 jobs and 55 minutes.
- Result: a first job names the merged pull request when the trees are equal, its head holds all of `develop` before the push and its required check is green; the other jobs are then skipped and the gate is green. Of the last 120 merged pull requests 116 landed with an equal tree; #2008 skips, #1878 (14 files apart) runs in full.
- Why: the same tree gives the same verdict, save for the few steps that read git's history; those run again on the next pull request. A missing answer costs a full run. `main` never skips.
- Retry when: a job of CI begins to read more than the tree.
- Model: Claude Opus 5.6. Link: the pull request of `ci/develop-repeat`.
