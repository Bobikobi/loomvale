## 2026-12-28 ✅ The code is read for known holes once a week, by a workflow of our own that no pull request waits for

- **What:** `.github/workflows/code-scan.yml` runs CodeQL over the TypeScript, the Python and the workflows every Sunday 03:17 UTC and by hand. Its findings wait in the Security tab, seen by the maintainers alone.
- **Why not GitHub's ready-made setup:** it runs on every pull request and every push, and our pull requests already wait for two machines' worth of checks. A hole that is a week old is found in time here: nothing reaches players between releases.
- **Left out:** tests and the browser scripts (wrong input on purpose), and the locked 3D page.
- **It takes effect with the release that carries it to `main`:** a schedule is read from there. The owner approved it on 28.12.
- **Retry when:** a real hole is found that a pull request brought in the same week: then the TypeScript part moves to pull requests that touch `server/` or `web/`.
- Model: claude-opus-5-6.
