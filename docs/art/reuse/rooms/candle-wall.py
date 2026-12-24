"""The wall behind the desk's candle in Maru's painted house: its painted glow was taken out as a block, whose top and left edge showed as a faint rectangle, by day and by night.
The block's first rows go over from the boards above it, column by column, in the room's picture and in its daylight alike; the candle keeps every pixel. Colours are mixed, nothing is drawn.
Run from the repo root, once (the sheet is written in place); a new cut of the sheet needs it again."""
import json
import numpy as np
from PIL import Image
F='game/painted/rooms/maru-house';d=json.load(open(F+'.json'));im=Image.open(F+'.png').convert('RGBA');a=np.asarray(im).astype(float).copy()
X0,X1,Y0,Y1=163,182,122,129                                     # the block in the room's art px: its columns, its first row, the candle's first row
def mend(frame,at):
    ox,oy=frame[0]-at[0],frame[1]-at[1];x0,x1,y0,y1=X0+ox,X1+ox,Y0+oy,Y1+oy
    a[y0:y0+15,x0,:3]=a[y0:y0+15,x0+1,:3]                       # the gap between the boards had grown a column wider beside the block
    above=a[y0-5:y0,x0:x1,:3].mean(0)
    for y in range(y0,y1):
        k=(y-y0+1)/(y1-y0+1);a[y,x0:x1,:3]=above*(1-k)+a[y,x0:x1,:3]*k
    return abs(a[y0,x0:x1,:3]-a[y0-1,x0:x1,:3]).sum(1).mean()
b=np.asarray(im).astype(float);r=d['room']
was=abs(b[r[1]+Y0,r[0]+X0:r[0]+X1,:3]-b[r[1]+Y0-1,r[0]+X0:r[0]+X1,:3]).sum(1).mean()
now=mend(r,(0,0));mend(d['daylight']['frame'],d['daylight']['at'])
Image.fromarray(a.round().astype(np.uint8)).save(F+'.png',optimize=True);print(f'step at the edge: {was:.1f} before, {now:.1f} now')
