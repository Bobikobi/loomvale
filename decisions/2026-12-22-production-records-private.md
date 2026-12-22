## 2026-12-22 ✅ Production records are kept in a private repo; the public tree keeps the rules and the numbers its checks need

**The rule:** a verdict's words, a picture's prompt and the options shown are written in the private record repo; the public repo keeps the code, the content, the rules, the credits, and number files with no word, name or prompt in them. A decision here gives its rule and its record id.
**Built:** `tools/standards/grade.json` and `clip-gates.json` are numbers alone; `standards:recompute --check` scores every example again from them alone. `pnpm check` refuses a new row that carries words or a prompt.
**Proven:** rebuilt standards equal the ones before on every threshold and score; the guard's two cases are in the pull request.
**Retry when:** a check needs a number that is not in the public files: add the number, never the row.
**Record:** chat:2026-12-22:cd9292c49a. **Model:** Claude Opus 5.6.
