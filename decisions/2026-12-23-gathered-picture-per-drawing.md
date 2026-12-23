## 2026-12-23 ✅ A node with several drawings may name a gathered picture for each

- **Rule:** `node.sprite_empty_more` lists one gathered picture for every entry of `node.sprite_more`, in the same order, so a plant keeps its own shape when it is picked. Left out, every drawing shows `sprite_empty`, as before.
- **Known by:** the gathered pictures are a family of their own under the name of `sprite_empty`, not of `sprite`: a stump has its own size, colours and 3D model, and would take the oak's otherwise.
- **Check:** `pnpm check` refuses a list of another length, a picture no kit has, and one that is already another look.
- **Retry when:** the young stages (`growth`) need a shape for each drawing too; they are shared today.
- **Evidence:** without the list all 4 test drawings show the one stump; with it each shows its own, and no standing oak changes its drawing (`game/test/node-drawing.test.ts`).
- **Model and link:** Claude Opus 5.6, public #1892.
