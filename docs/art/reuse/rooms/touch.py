"""The last touches on two of the rooms' pieces (the manager's look of 22.12). Args: a folder with fit/<name>.out.png.
The magenta ground bled into the edge cells of the draws as violet and bright red: in a fringe they go to the linen ramp by
lightness, on a cloth's side to its dark red. Colours are swapped, nothing is drawn. Run between importSprite and window-night.py."""
from PIL import Image
import os,sys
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
# the mat of the second draw: one stray brown fleck in its plain field goes to the field's own red
f=S+'door_mat.out.png';im=Image.open(f).convert('RGBA');p=im.load();n=0
for y in range(7,25):
    for x in range(11,53):
        if '#%02x%02x%02x'%p[x,y][:3] not in RED: p[x,y]=rgb('#5e1c28')+(255,);n+=1
im.save(f);print('door_mat',n,'cells')
# the sack's lit cloth came out in the skin colours: to the linen ramp by lightness; the magenta's bleed in an ink edge goes to the ink
for n in ('flour_sack','mushroom_crate','potted_herb','scale'):
    f=S+n+'.out.png'
    if not os.path.exists(f): continue
    im=Image.open(f).convert('RGBA');p=im.load();k=0
    for y in range(im.height):
        for x in range(im.width):
            c='#%02x%02x%02x'%p[x,y][:3]
            if not p[x,y][3]: continue
            if n=='flour_sack' and c in {'#f3c7a0','#d38c66','#fae3c8'}: v='#d6ae62' if c!='#fae3c8' else '#ece0b4'
            elif c in VIOLET or c in {'#3d1220','#172a52','#0f1c3b','#241238','#43204a'}: v='#1b1a2e'
            else: continue
            p[x,y]=rgb(v)+(255,);k+=1
    im.save(f);print(n,k,'cells')
