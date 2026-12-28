"""The window's sheet: the day frame, then the night frame: the panes' sky and hill to dark blues by a colour swap, everything else one step darker."""
from PIL import Image
import sys
S=sys.argv[1].rstrip('/')+'/'
im=Image.open(S+'fit/shop_window.out.png').convert('RGBA');w,h=im.size
R=[['#1b1a2e','#3a3554','#5d6177','#8f94a8','#c6cad6','#f5f4ef'],['#2a1810','#3d2618','#6e4226','#9e6b3c','#c99a5e','#ebd3a2'],['#1f1210','#3f1e17','#5e2e20','#7f452a','#a3633a','#cc8e55'],['#44301f','#644a2e','#7e5d3c','#a8834f','#d6ae62','#ece0b4'],['#15301f','#1f3d2b','#2e6b3b','#4c9a3f','#84c450','#c8e88a']]
D={r[i]:r[i-1] for r in R for i in range(1,6)};D['#f3c7a0']='#d6ae62'  # the curtain's lightest cells go down with the rest of the cloth
# the glass is found by place: inside the frame, not wood, not curtain, not pot
n=im.copy();p=n.load();sky={'#7cc4ec':'#172a52','#c4ecf8':'#172a52','#c6cad6':'#172a52','#f5f4ef':'#172a52'}
for y in range(h):
  for x in range(w):
    c=p[x,y]
    if not c[3]: continue
    k='#%02x%02x%02x'%c[:3];k2=sky.get(k) or D.get(k,k);p[x,y]=tuple(int(k2[i:i+2],16) for i in(1,3,5))+(255,)
# the lower panes: the haze to a deeper blue and the hill to a dark green, spread from the sky, held left of the curtain
q=im.load();SK={'#7cc4ec','#c4ecf8','#c6cad6'};HZ={'#ece0b4','#ebd3a2'};GR={'#c8e88a','#84c450'}
k=lambda x,y:'#%02x%02x%02x'%q[x,y][:3]
seen=set();st=[(x,y) for x in list(range(19,41))+list(range(47,66)) for y in range(43,49) if k(x,y) in SK]
while st:
  x,y=st.pop()
  if (x,y) in seen or not (43<=y<=61 and (19<=x<=40 or 47<=x<=65)): continue
  c=k(x,y)
  if c not in SK|HZ|GR or (c=='#84c450' and x<=33): continue
  seen.add((x,y));v='#1f3d2b' if c in GR else '#172a52' if c in SK else '#275a99' if y>=56 else '#172a52'
  p[x,y]=tuple(int(v[i:i+2],16) for i in(1,3,5))+(255,)
  st+=[(x+1,y),(x-1,y),(x,y+1),(x,y-1)]
s=Image.new('RGBA',(w*2,h));s.paste(im,(0,0));s.paste(n,(w,0));s.save(S+'fit/shop_window.sheet.png')
