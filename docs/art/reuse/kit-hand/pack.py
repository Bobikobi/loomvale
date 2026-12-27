"""Cuts the valley painting's own things that stand in for the kit's pieces on this land, and packs them: game/painted/valley-v1.cuts.png and .cuts.json.
python3 docs/art/reuse/kit-hand/pack.py PAINTING STUMP OUT_DIR [KIND,KIND]
PAINTING: the whole painting at its own size, 2483 x 1792. STUMP: our own draft of a cut stump (the painting has none), stump-80215528e8fc. Neither picture is in this repository.
The painting's own pixels, one to one; the sapling is the painted young tree reduced, as the valley's young woods are; the stump is reduced to the kit stump's height and takes the painted trunks' colours. `pad`: the empty rows the kit's own sheet leaves under its foot, in art px, so a cut's foot stands on the kit's row
and meets the foot disc the walker already goes round. `ALSO`: where the painted woods
(game/painted/valley-v1.woods.json) set the same tree again, in the painting's px, so the game keeps its copies apart from those too.
`over`: the painting's own thing there wears this cut too (its three berry bushes, which nobody can pick, stand picked).
`of`: a stage's cut goes with the grown thing's cut of that number. KIND,KIND packs those kinds alone."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image
import cutlib as C

PIT = np.asarray(Image.open(Path(__file__).parent.parent / 'the-pit' / 'native-46x26.png').convert('RGBA'))

def kinds(p, stump):
    reed = lambda box, polys, t=9: C.cut(p, box, polys, t, C.WATER)
    bush = lambda box, pts, *keep: C.cut(p, box, [pts], 3, C.BUSH, keep=keep)   # keep: berries on the rim, so none is left beside the picked bush
    bushes = [
        bush((252, 180, 324, 244), [(266, 213), (270, 203), (274, 197), (279, 197), (283, 193), (296, 193), (301, 197), (310, 200), (312, 209), (315, 215), (312, 224), (306, 231), (290, 235), (276, 232), (270, 224), (267, 218)], (301, 197), (301, 198), (270, 207), (271, 207), (272, 207)),
        bush((130, 290, 192, 346), [(140, 313), (146, 305), (152, 302), (158, 300), (162, 303), (170, 303), (178, 307), (183, 315), (184, 326), (178, 334), (168, 340), (154, 339), (145, 333), (141, 326)], (152, 303), (153, 303), (154, 303)),
        bush((20, 420, 74, 470), [(26, 440), (29, 433), (33, 428), (42, 426), (56, 426), (62, 430), (65, 437), (69, 444), (67, 456), (60, 463), (46, 465), (33, 462), (27, 455)], (50, 427), (51, 428)),
    ]
    r, b = C.round_, C.bole
    oaks = [
        C.tree(p, r(1003, 694, 43, 40), b(1003, 760, 40), (955, 650, 1052, 765), peel=3),
        C.tree(p, r(846, 968, 43, 37), b(847, 1029, 40), (800, 925, 895, 1035), -25, peel=3),
        C.tree(p, r(973, 1037, 44, 38), b(980, 1100, 40), (925, 995, 1025, 1105), -25),
        C.tree(p, [(702, 665), (706, 648), (716, 634), (730, 627), (745, 626), (756, 632), (771, 642), (775, 660), (770, 682), (752, 690), (715, 690), (702, 680)], b(740, 719, 42), (696, 620, 782, 724)),
        C.tree(p, r(812, 723, 41, 40), b(818, 782, 40), (765, 680, 860, 787)),
        C.tree(p, r(730, 920, 39, 38), b(734, 979, 40), (686, 880, 778, 984), -25),
        C.tree(p, [(1088, 1140), (1096, 1112), (1120, 1102), (1145, 1102), (1163, 1112), (1166, 1128), (1177, 1138), (1180, 1155), (1168, 1172), (1152, 1176), (1135, 1168), (1118, 1176), (1100, 1174), (1087, 1160)],
               [(1118, 1155), (1148, 1155), (1160, 1158), (1156, 1168), (1142, 1176), (1142, 1189), (1152, 1194), (1149, 1202), (1117, 1202), (1114, 1197), (1124, 1189), (1124, 1176), (1114, 1166)], (1080, 1095, 1185, 1210), -22, peel=5),
        C.tree(p, [(1156, 1232), (1162, 1204), (1172, 1188), (1186, 1183), (1206, 1184), (1222, 1196), (1230, 1214), (1230, 1236), (1222, 1250), (1202, 1254), (1172, 1254), (1158, 1246)],
               [(1179, 1247), (1209, 1247), (1203, 1260), (1203, 1270), (1207, 1278), (1204, 1283), (1183, 1283), (1180, 1277), (1185, 1268), (1185, 1258)], (1150, 1178, 1236, 1288), -22, -1, 5),
    ]
    young = C.tree(p, [(884, 1210), (892, 1198), (906, 1192), (922, 1196), (933, 1206), (938, 1220), (935, 1233), (928, 1240), (918, 1243), (908, 1242), (890, 1240), (884, 1226)], b(908, 1262, 28, 5, 11), (878, 1188, 942, 1268), -22)
    cut_stump = np.asarray(Image.open(stump).convert('RGBA')); cut_stump = cut_stump[tuple(slice(v.min(), v.max() + 1) for v in np.nonzero(cut_stump[..., 3] > 127))]
    cut_stump = C.in_wood_of(C.reduced(cut_stump, 19 / cut_stump.shape[0]), [oaks[0][0], oaks[3][0], oaks[4][0]])
    return {
        'props/tree_oak': {'pad': 11, 'cuts': oaks},
        'props/young_tree': {'pad': 11, 'cuts': [young]},
        'props/sapling': {'pad': 0, 'cuts': [(C.reduced(young[0], 55 / young[0].shape[0]), young[1])]},
        'props/stump': {'pad': 0, 'cuts': [(cut_stump, None)]},
        # not packed: the owner's pick of 06.12 is the kit's dark tree, and this one is paler than the living trunks
        'props/dead_tree': {'pad': 8, 'cuts': [C.wood(p, (820, 1195, 920, 1330), (870, 1280))]},
        'props/bush_berry': {'pad': 0, 'cuts': bushes},
        'props/bush_empty': {'pad': 0, 'of': 'bush_berry', 'over': True, 'cuts': [(C.picked(a), at) for a, at in bushes]},
        'props/reeds': {'pad': 0, 'cuts': [
            reed((66, 1438, 132, 1512), [[(74, 1489), (80, 1472), (83, 1470), (85, 1459), (89, 1459), (91, 1468), (93, 1451), (97, 1450), (97, 1444), (102, 1444), (103, 1452), (105, 1449), (109, 1449), (108, 1466), (112, 1477), (116, 1478), (116, 1483), (118, 1469), (122, 1469), (122, 1486), (127, 1488), (124, 1495), (121, 1502), (84, 1502), (80, 1500)], [(76, 1471), (81, 1471), (82, 1486), (76, 1484)]]),
            reed((388, 1645, 456, 1702), [[(396, 1692), (400, 1683), (400, 1671), (403, 1670), (408, 1674), (409, 1664), (413, 1663), (416, 1668), (412, 1650), (416, 1648), (421, 1658), (424, 1668), (424, 1656), (430, 1656), (430, 1672), (438, 1674), (441, 1673), (444, 1667), (449, 1667), (447, 1676), (451, 1680), (450, 1692), (445, 1701), (400, 1701)]], 8),
            reed((588, 1462, 646, 1530), [[(590, 1489), (596, 1478), (598, 1475), (603, 1488), (606, 1483), (610, 1474), (616, 1474), (617, 1463), (624, 1463), (624, 1478), (629, 1482), (633, 1492), (642, 1500), (641, 1514), (636, 1521), (616, 1521), (613, 1512), (596, 1516), (590, 1500)]]),
            reed((158, 1545, 206, 1595), [[(163, 1572), (168, 1568), (167, 1555), (172, 1554), (173, 1558), (177, 1557), (177, 1549), (182, 1549), (183, 1558), (185, 1555), (189, 1555), (189, 1571), (195, 1574), (190, 1588), (170, 1588)]]),
        ]},
        # three grey stones on the meadow by the town path: the plaza's pale heap was the brightest thing on the lake's shore by day
        'props/rubble': {'pad': 1, 'cuts': [C.cut(p, (1095, 330, 1160, 390), [[(1127,344),(1132,344),(1133,345),(1134,346),(1135,348),(1136,350),(1137,353),(1138,357),(1138,360),(1140,362),(1141,363),(1142,365),(1143,367),(1144,369),(1144,371),(1142,373),(1140,374),(1138,375),(1132,375),(1130,373),(1126,372),(1125,371),(1121,371),(1120,370),(1117,372),(1112,372),(1110,370),(1109,369),(1109,366),(1111,363),(1115,361),(1115,358),(1116,356),(1118,352),(1120,349),(1122,347),(1124,345)]], 3)]},
        # the painting holds no pit: drawn into the painted ground at map tile 23,11 and cut out of it (docs/art/reuse/the-pit); `fx`: the hole's own middle, its lowest rows lie to one side of it
        'props/hazard_pit': {'pad': 0, 'fx': 24, 'cuts': [(PIT, None)]},
    }

ALSO = {'tree_oak-2': [[893, 390]], 'tree_oak-5': [[1015, 597], [1080, 726]], 'tree_oak-8': [[1015, 642]]}
# where a thing keeps the kit's drawing (its foot, scene px): the moon reeds at map tile 10,24 cover a smeared hole in today's plate; goes when the plate is whole there
KEEP = {'props/reeds': [[608, 1536]]}
SHEET_W = 512

def pack(p, stump, out, only='', scene='valley-v1'):
    rows, pics = [], []
    ks = {n: k for n, k in kinds(p, stump).items() if not only or n.split('/')[1] in only.split(',')}
    for kind, k in ks.items():
        for n, (rgba, at) in enumerate(k['cuts']):
            id_ = f"{kind.split('/')[1]}-{n + 1}"; h, w = rgba.shape[:2]; foot = rgba[max(0, h - 4):, :, 3] > 0
            fx = k.get('fx', int(round(np.nonzero(foot)[1].mean() + .5)))
            rows.append({'kind': kind, 'id': id_, 'w': w, 'h': h, 'fx': fx, **({'from': [at[0] + fx, at[1] + h]} if at and kind != 'props/sapling' and 'of' not in k else {}), **({'over': [int(at[0]), int(at[1])]} if 'over' in k else {}), **({'also': ALSO[id_]} if id_ in ALSO else {}), **({'of': f"{k['of']}-{n + 1}"} if 'of' in k else {})}); pics.append(rgba)
    x = y = rowh = 0
    for i in sorted(range(len(rows)), key=lambda i: -rows[i]['h']):
        r = rows[i]
        if x + r['w'] > SHEET_W: x = 0; y += rowh + 2; rowh = 0
        r['sx'], r['sy'] = x, y; x += r['w'] + 2; rowh = max(rowh, r['h'])
    sheet = np.zeros((y + rowh, SHEET_W, 4), np.uint8)
    for r, a in zip(rows, pics): sheet[r['sy']:r['sy'] + r['h'], r['sx']:r['sx'] + r['w']] = a
    Image.fromarray(sheet).save(f'{out}/{scene}.cuts.png', optimize=True)
    data = {'format': 1, 'scene': scene, 'sheet': {'w': SHEET_W, 'h': int(sheet.shape[0])}, 'kinds': {n: {'pad': k['pad'], **({'keep': KEEP[n]} if n in KEEP else {})} for n, k in ks.items()}, 'pieces': rows}
    with open(f'{out}/{scene}.cuts.json', 'w') as f: json.dump(data, f, separators=(',', ':')); f.write('\n')
    for r in rows: print(r)

if __name__ == '__main__':
    pack(C.Painting(sys.argv[1]), *sys.argv[2:5])
