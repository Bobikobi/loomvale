"""What an open door shows of a finished room, cut from the room's own painting: 15 x 29 art px, the opening of a house door, for game/src/door-room.ts.
Args: the sheet's name (game/painted/rooms/<name>.png and .json), the door's cell (room-house.ts `door`), then the rows in the room's picture: the wall's first,
the floor's first and the floor's last. A person is 96 art px in a room and 50 in the valley, so the opening is 29 art px of the room wide, at the door's own
column; the wall and the floor are each brought to their share of its height by area average, then to 28 colours. The light is laid on by the game (door-leaf.ts).
Maru's: door-view.py maru-house 6 106 172 200; Pell's shop: door-view.py pell-shop 3 106 178 206"""
from PIL import Image
import numpy as np,base64,json,sys
name,(cell,w0,f0,f1)=sys.argv[1],map(int,sys.argv[2:6])
W,H,WALL,WIDE=15,29,15,29
d=json.load(open(f'game/painted/rooms/{name}.json'));x,y,w,h=d['room']
room=Image.open(f'game/painted/rooms/{name}.png').convert('RGB').crop((x,y,x+w,y+h))
left=d['inside'][0]+cell*32+16-WIDE//2
part=lambda a,b,n:np.asarray(room.crop((left,a,left+WIDE,b)).resize((W,n),Image.BOX))
view=Image.fromarray(np.vstack([part(w0,f0,WALL),part(f0,f1,H-WALL)])).quantize(28,dither=Image.Dither.NONE).convert('RGB')
print(base64.b64encode(view.tobytes()).decode())
