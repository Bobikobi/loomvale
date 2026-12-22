"""The last touches on two of the rooms' pieces (the manager's look of 22.12). Args: a folder with fit/<name>.out.png.
The magenta ground bled into the edge cells of the draws as violet and bright red: in a fringe they go to the linen ramp by
lightness, on a cloth's side to its dark red. Colours are swapped, nothing is drawn. Run between importSprite and window-night.py."""
from PIL import Image
import sys
S=sys.argv[1].rstrip('/')+'/fit/'
LINEN=['#44301f','#644a2e','#7e5d3c','#a8834f','#d6ae62','#ece0b4']
VIOLET={'#5b3373','#9a5bb0','#43204a','#7c4593','#c28bc9'};RED={'#3d1220','#5e1c28','#a8302f','#e2533f','#f6a07f','#fbcaa6','#d38c66','#9aa7b0'}
rgb=lambda c:tuple(int(c[i:i+2],16) for i in(1,3,5))
lum=lambda c:sum(a*b for a,b in zip(c,(.299,.587,.114)))
def touch(name,fringe):
    f=S+name+'.out.png';im=Image.open(f).convert('RGBA');p=im.load();n=0
    for y in range(im.height):
        for x in range(im.width):
            if not p[x,y][3]: continue
            c='#%02x%02x%02x'%p[x,y][:3];end=fringe(x,y,im)
            if end and c in VIOLET|RED: v=min(LINEN,key=lambda k:abs(lum(rgb(k))-lum(p[x,y])))
            elif c in VIOLET: v='#5e1c28'
            else: continue
            p[x,y]=rgb(v)+(255,);n+=1
    im.save(f);print(name,n,'cells')
touch('runner',lambda x,y,im:y<12 or y>=im.height-12)
touch('door_mat',lambda x,y,im:False)
