# python3 cutflame.py OUT_NAME SRC.png : erases the drawer's outline (the exact outline colour (27,26,46), edge pixels only, repeatedly) from a flame frame; nothing is painted. Prints the count and the dark-ring check.
import sys, colorsys
from PIL import Image
OUT=(27,26,46)
src=Image.open(sys.argv[2]).convert('RGBA'); px=src.load(); W,H=src.size
def edge(x,y): return any(not(0<=X<W and 0<=Y<H) or px[X,Y][3]<128 for X,Y in((x+1,y),(x-1,y),(x,y+1),(x,y-1),(x+1,y+1),(x-1,y-1),(x+1,y-1),(x-1,y+1)))
n=0
while True:
    kill=[(x,y) for y in range(H) for x in range(W) if px[x,y][3]>=128 and px[x,y][:3]==OUT and edge(x,y)]
    if not kill: break
    for x,y in kill: px[x,y]=(0,0,0,0); n+=1
# dark-ring check: edge pixels with value < 0.40 after the cut
dark=tot=0
for y in range(H):
    for x in range(W):
        if px[x,y][3]>=128 and edge(x,y):
            tot+=1; r,g,b,a=px[x,y]
            if colorsys.rgb_to_hsv(r/255,g/255,b/255)[2]<0.40: dark+=1
inner=sum(1 for y in range(H) for x in range(W) if px[x,y][3]>=128 and px[x,y][:3]==OUT)
# detached licks: 8-connected components other than the largest are erased (the fire-answers rule: no lick cut loose from the body)
seen=set(); comps=[]
for y in range(H):
    for x in range(W):
        if px[x,y][3]>=128 and (x,y) not in seen:
            st=[(x,y)]; seen.add((x,y)); comp=[]
            while st:
                cx,cy=st.pop(); comp.append((cx,cy))
                for dx in(-1,0,1):
                    for dy in(-1,0,1):
                        X,Y=cx+dx,cy+dy
                        if 0<=X<W and 0<=Y<H and px[X,Y][3]>=128 and (X,Y) not in seen: seen.add((X,Y)); st.append((X,Y))
            comps.append(comp)
comps.sort(key=len,reverse=True); loose=[len(c) for c in comps[1:]]
for c in comps[1:]:
    for x,y in c: px[x,y]=(0,0,0,0)
# the foot: the lowest row of the body, moved to the canvas bottom; headroom above the tallest frame: canvas HEIGHT 120
bb=src.getbbox(); body=src.crop((0,0,W,bb[3]))
HEAD=int(sys.argv[3]) if len(sys.argv)>3 else 120
canvas=Image.new('RGBA',(W,HEAD),(0,0,0,0)); canvas.alpha_composite(body,(0,HEAD-body.height)); src=canvas
src.save(f'pieces/{sys.argv[1]}.png'); print('detached pieces erased',loose,end=' '); print(sys.argv[1],'erased',n,'edge px',tot,'dark edge px',dark,'navy left inside',inner,'bbox',src.getbbox())
# the normal map (half size, RGB) padded the same way: flat normal above the body
import os
nsrc=sys.argv[2].replace('.png','_n.png')
if os.path.exists(nsrc):
    nm=Image.open(nsrc).convert('RGB'); k=nm.width/ W
    top=nm.height-int(round(body.height*k)) if False else 0
    pad=Image.new('RGB',(nm.width,int(HEAD*k)),nm.getpixel((0,0))); pad.paste(nm.crop((0,0,nm.width,int(round(bb[3]*k)))),(0,pad.height-int(round(bb[3]*k)))); pad.save(f'pieces/{sys.argv[1]}_n.png'); print('normal',pad.size)
