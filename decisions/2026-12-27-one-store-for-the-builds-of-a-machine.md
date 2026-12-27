## 2026-12-27 ✅ The builds and checkouts of one machine share their pictures through one store of hard links

With `LOOMVALE_BLOB_DIR` set, a picture lies once in that folder under its sha256, read-only, and every downloaded build and placed land on the same disk is a hard link to it. Without it nothing changes.

- **Why:** two builds of different branches had 679 of about 740 files in common, and hundreds of builds of about 61 MB lay on one machine.
- **No reservation while publishing:** the first draft held a folder per file while it wrote; a killed process left it behind and that file was copied from then on without a word. The link itself refuses a second writer, so nothing is held.
- **Never written through:** a linked file is 0444 and the tools replace a file by a new one. Code and pages of a build stay plain files, because trials patch them in place.
- **Held by:** `tools/test/blob-store.test.ts`.
- **Retry when:** builds must be shared between disks (a hard link cannot cross; a copy-on-write disk could). Model: Claude Opus 5.6, first draft Codex.
