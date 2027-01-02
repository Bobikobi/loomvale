## 2027-01-02 ✅ The wood south of the town stands in the new trees, and the old style goes out

- **Rule:** the wood round tile 23,22 stands in the new kinds (`valley-v1.woods.json`), and the map's kit oaks and dead trees wear new drawings (`valley-v1.cuts.json`). An old tree taken out there is out for good: its piece and its foot go into `gone` in `valley-v1.blocks.json`, and one that could be felled stays as a `redrawn` node in `valley-v1.trees.json` with a cut of the size its logs ask for.
- **Records:** chat:2027-01-02:95da29045c, chat:2027-01-02:21a378e5df, chat:2027-01-02:7300bbad85, chat:2027-01-02:4215a3c383, chat:2027-01-02:2ea26850b7, chat:2027-01-02:87e88270c6.
- **Source and licence:** drawn for this game with an image model, no outside art; licensed as the game's content (CC BY-SA).
- **Owed:** the new trees do not sway, the stump and the young stages are still the old drawings.
- **Retry when:** a tree is taken out elsewhere: add it to `gone`, never to a restore's line.
