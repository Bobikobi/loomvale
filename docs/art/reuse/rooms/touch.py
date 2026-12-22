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
for n in ('flour_sack','mushroom_crate','potted_herb','scale','counter_stew'):
    f=S+n+'.out.png'
    if not os.path.exists(f): continue
    im=Image.open(f).convert('RGBA');p=im.load();k=0
    for y in range(im.height):
        for x in range(im.width):
            c='#%02x%02x%02x'%p[x,y][:3]
            if not p[x,y][3]: continue
            if n=='flour_sack' and c in {'#f3c7a0','#d38c66','#fae3c8'}: v='#d6ae62' if c!='#fae3c8' else '#ece0b4'
            elif n=='scale' and c in RED: v='#44301f'      # the ground's bleed inside the pans' cords
            elif n=='counter_stew' and c in {'#e2533f','#f6a07f','#a8302f'}: v='#cf6a23' if c!='#a8302f' else '#a9481a'   # red flecks in the clay
            elif c in VIOLET or c in {'#3d1220','#172a52','#0f1c3b','#241238','#43204a'}: v='#1b1a2e'
            else: continue
            p[x,y]=rgb(v)+(255,);k+=1
    im.save(f);print(n,k,'cells')
# the herb's few grey-violet specks (buds at the draw's size, dots at ours) join the leaves, and its soft edge cells close to the ink
f=S+'potted_herb.out.png'
if os.path.exists(f):
    im=Image.open(f).convert('RGBA');p=im.load();w,h=im.size;k=0
    out=lambda x,y:not(0<=x<w and 0<=y<h) or not p[x,y][3]
    edge={(x,y) for y in range(h) for x in range(w) if p[x,y][3] and any(out(x+a,y+b) for a,b in((1,0),(-1,0),(0,1),(0,-1)))}
    for y in range(h):
        for x in range(w):
            c='#%02x%02x%02x'%p[x,y][:3]
            if (x,y) in edge and c=='#3a3554': v='#1b1a2e'
            elif (x,y) not in edge and c in {'#8f94a8','#c6cad6','#5d6177'}: v='#84c450' if c!='#5d6177' else '#4c9a3f'
            else: continue
            p[x,y]=rgb(v)+(255,);k+=1
    im.save(f);print('potted_herb',k,'cells')
# the scale's two small triangles between cords and pan are closed with the pans' own shade: the kit takes no see-through speck under 24 px
f=S+'scale.out.png'
if os.path.exists(f):
    im=Image.open(f).convert('RGBA');p=im.load();w,h=im.size;st=[(x,y) for x in range(w) for y in range(h) if (x in(0,w-1) or y in(0,h-1)) and not p[x,y][3]];seen=set(st)
    while st:
        x,y=st.pop()
        for q in((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
            if 0<=q[0]<w and 0<=q[1]<h and q not in seen and not p[q][3]: seen.add(q);st.append(q)
    k=[(x,y) for x in range(w) for y in range(h) if not p[x,y][3] and (x,y) not in seen]
    for q in k: p[q]=rgb('#44301f')+(255,)
    im.save(f);print('scale',len(k),'cells closed')
# at the smaller sizes a few dark edge cells mixed with the ink outline: those go to the ink itself
for n in ('flour_sack','pear_barrel','counter_stew'):
    f=S+n+'.out.png'
    if not os.path.exists(f): continue
    im=Image.open(f).convert('RGBA');p=im.load();w,h=im.size;k=0
    out=lambda x,y:not(0<=x<w and 0<=y<h) or not p[x,y][3]
    edge=[(x,y) for y in range(h) for x in range(w) if p[x,y][3] and any(out(x+a,y+b) for a,b in((1,0),(-1,0),(0,1),(0,-1)))]
    for q in edge:
        if p[q][:3]!=rgb('#1b1a2e') and lum(p[q])<90: p[q]=rgb('#1b1a2e')+(255,);k+=1
    im.save(f);print(n,k,'of',len(edge),'edge cells, left',sum(p[q][:3]!=rgb('#1b1a2e') for q in edge))
