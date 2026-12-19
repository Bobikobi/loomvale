# The bag grid in the skill tree (proposal)

The bag is now a grid of cells (DECISIONS 2026-12-09, `docs/team/NEXT.md` "bag-grid-by-size"): no bag 4 x 3, a satchel 6 x 4, a frame pack 6 x 6, a human one column wider, the storage chest one row taller. Room to carry grows with the bags, and a bag is a made thing, so what a player can grow here belongs to Handcraft (`content/core/schools/handcraft.json`). The pull request's line is `Tree: extends the tree: docs/design/BAG_GRID_TREE.md`.

Today no live node touches the grid: the three sizes come from recipes, the race and the camp. This page proposes the nodes that let a made bag hold more. Nothing here is built; the effects below do not exist in the kernel yet and the numbers wait for the owner and `pnpm values`.

## Where it sits

Handcraft's branch of careful work. The nodes hang off `careful-work` (the major node that fails less), the way `tinker` and `fine-fingers` do, and each one reads as work done to a bag: seams, straps, pockets.

## Proposed nodes (the school file's node format)

```json
[
  {
    "id": "deep-pockets",
    "name": "Deep pockets",
    "text": "A bag you have made holds two more rows.",
    "size": "small",
    "needs": ["careful-work"],
    "effect": "bag_rows_made",
    "value": 2,
    "icon": "core/satchel"
  },
  {
    "id": "wide-straps",
    "name": "Wide straps",
    "text": "A bag you have made holds two more columns.",
    "size": "small",
    "needs": ["deep-pockets"],
    "effect": "bag_columns_made",
    "value": 2,
    "icon": "core/frame-pack"
  }
]
```

- `bag_rows_made` and `bag_columns_made` add to the grid of a bag on the back that the player made (a satchel, a frame pack), never to bare hands and never to the human's own extra column, which stays a body fact.
- Both are small nodes of two small cells' line each (one old cell is 2 x 2 small cells since 19.12.2026, DECISIONS 2026-12-19), so the largest bag a player can reach is 16 x 14 (a human frame pack with both nodes), and the weight bar still sets the pace: more room is not more strength.
- The kernel work (two new effects in `kernel/src/state.ts` `bagGrid`, the schema entries, the `values.lock.json` anchor) is its own pull request; this page only places the growth in the tree so the design is not decided twice.

## Open for the owner

- Whether a made bag should grow at all, or only the recipes' tiers do (a third bag above the frame pack instead of two nodes).
- The two numbers, and whether the human's column adds before or after them.
