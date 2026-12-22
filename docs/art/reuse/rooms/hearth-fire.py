"""The hearth's sheet of three frames from its one drawing: as drawn, the fire box mirrored, and the fire one step down its own ramp.
Args: a folder with fit/hearth.out.png. Only the fire box's inside changes; colours are swapped and cells mirrored, nothing is drawn."""
from PIL import Image,ImageOps
import sys
S=sys.argv[1].rstrip('/')+'/fit/'
im=Image.open(S+'hearth.out.png').convert('RGBA');w,h=im.size;BOX=(86,144,113,160)   # the inside of the stove's open door
DOWN={'#f8de62':'#eda83a','#eda83a':'#e08a2a','#e08a2a':'#b8661f','#b8661f':'#6e2d14','#e2533f':'#a8302f','#a8302f':'#5e1c28'}
f=im.crop(BOX);a=im.copy();a.paste(ImageOps.mirror(f),BOX[:2])
d=f.copy();p=d.load()
for y in range(d.height):
    for x in range(d.width):
        c=DOWN.get('#%02x%02x%02x'%p[x,y][:3])
        if c: p[x,y]=tuple(int(c[i:i+2],16) for i in(1,3,5))+(p[x,y][3],)
b=im.copy();b.paste(d,BOX[:2])
s=Image.new('RGBA',(w*3,h))
for i,k in enumerate((im,a,b)): s.paste(k,(i*w,0))
s.save(S+'hearth.sheet.png')
