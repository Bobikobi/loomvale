"""Maru's lantern as a sheet of two frames, like the window's: by day with the flame out, by night lit. Arg: a folder with fit/hanging_lantern.out.png.
Colours are swapped, nothing is drawn: the iron's blues and greens (the post stood on grass under a sky) go to the grey ramp, and in the day frame the
lit glass goes to dim glass, the flame to the candle's pale wax and the firelight on the iron to plain iron."""
from PIL import Image
import sys
S=sys.argv[1].rstrip('/')+'/fit/hanging_lantern'
IRON={'#172a52':'#3a3554','#275a99':'#5d6177','#3f8fd1':'#8f94a8','#1f3d2b':'#3a3554','#f6a07f':'#f8de62',
      '#7cc4ec':'#c6cad6','#2e6b3b':'#3a3554','#4c9a3f':'#5d6177','#e2533f':'#b8661f','#a8302f':'#6e2d14','#5e1c28':'#3d2618'}
OUT={'#f5f4ef':'#c6cad6','#fff3a8':'#8f94a8','#f8de62':'#8f94a8','#eda83a':'#5d6177','#e08a2a':'#5d6177','#b8661f':'#3a3554','#6e2d14':'#3a3554',
     '#d38c66':'#8f94a8','#c99a5e':'#8f94a8','#9e6b3c':'#5d6177','#6e4226':'#3a3554','#3d2618':'#1b1a2e'}
rgb=lambda c:tuple(int(c[i:i+2],16) for i in(1,3,5))
im=Image.open(S+'.out.png').convert('RGBA');w,h=im.size
def swap(src,table):
    o=src.copy();p=o.load();n=0
    for y in range(h):
        for x in range(w):
            c='#%02x%02x%02x'%p[x,y][:3]
            if p[x,y][3] and c in table: p[x,y]=rgb(table[c])+(255,);n+=1
    return o,n
night,a=swap(im,IRON);day,b=swap(night,OUT)
s=Image.new('RGBA',(w*2,h));s.paste(day,(0,0));s.paste(night,(w,0));s.save(S+'.sheet.png');print('hanging_lantern',a,'iron cells',b,'glass cells')
