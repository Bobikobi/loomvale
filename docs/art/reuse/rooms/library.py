"""Two of Pell's pieces from drawings the library already had. Args: the drafts cache (.scratch/art-drafts), a folder for the results.
The shelf (draft b134b2452401e718) is read at its own grid of about 13.9 px a cell and not resized. The curled cat (draft
a6723585527d4929) keeps its pixels; its grey coat goes to the ginger of the shop's cat by lightness. Each is written at 8 px a cell on
magenta to fit/<name>.png for importSprite. Colours are swapped, nothing is drawn."""
from PIL import Image
import numpy as np,sys,os
A,S=sys.argv[1].rstrip('/')+'/',sys.argv[2].rstrip('/')+'/fit/';os.makedirs(S,exist_ok=True)
MAG=(255,0,255)
def save(px,on,w,h,name):
    ih,iw=on.shape;out=np.zeros((h,w,3));out[:]=MAG;ox=(w-iw)//2;oy=h-1-ih
    o=out[oy:oy+ih,ox:ox+iw];o[on]=px[on];Image.fromarray(out.round().astype(np.uint8)).resize((w*8,h*8),0).save(S+name+'.png');print(name,iw,ih,'in',w,h)
a=np.asarray(Image.open(A+'b134b2452401e718.png').convert('RGB')).astype(float)
m=~((a[...,0]>150)&(a[...,2]>150)&(a[...,1]<110)&(abs(a[...,0]-a[...,2])<90))
c=np.where(m.sum(0)>6)[0];r=np.where(m.sum(1)>6)[0];a=a[r[0]:r[-1]+1,c[0]:c[-1]+1];m=m[r[0]:r[-1]+1,c[0]:c[-1]+1]
G=13.93;iw,ih=round(m.shape[1]/G),round(m.shape[0]/G);px=np.zeros((ih,iw,3));on=np.zeros((ih,iw),bool)
for y in range(ih):
    for x in range(iw):                                  # each cell is the middle of its own block, so no two blocks mix
        s=np.s_[int((y+.25)*m.shape[0]/ih):int((y+.75)*m.shape[0]/ih),int((x+.25)*m.shape[1]/iw):int((x+.75)*m.shape[1]/iw)]
        on[y,x]=m[s].mean()>.5;px[y,x]=np.median(a[s].reshape(-1,3),0)
for y in range(1,ih-1):                                  # a violet cell read as the magenta ground, closed in by the shelf: its neighbour's colour
    for x in range(1,iw-1):
        if not on[y,x] and on[y-1,x] and on[y+1,x] and on[y,x-1] and on[y,x+1]: on[y,x]=True;px[y,x]=px[y,x-1]
# its top board and side posts were gold; they go to the room's wood by lightness, the goods on the shelves stay
WOOD=['#3d2618','#5e2e20','#7f452a','#a3633a','#cc8e55'];yy,xx=np.mgrid[:ih,:iw];wood=on&((yy<14)|(xx<13)|(xx>=iw-13))
L=px@np.array([.299,.587,.114]);violet=wood&(px[...,2]>px[...,1]+8)&(px[...,2]>px[...,0]);warm=wood&~violet&(L>42)
px[violet]=(27,26,46)
for i,c in enumerate(WOOD): px[warm&(np.digitize(L,[70,100,135,175])==i)]=[int(c[j:j+2],16) for j in(1,3,5)]
save(px,on,76,72,'jar_shelf')
k=Image.open(A+'a6723585527d4929.png').convert('RGBA');k=np.asarray(k.crop(k.getbbox())).astype(float)
p=k[...,:3].copy();on=k[...,3]>127;L=p@np.array([.299,.587,.114]);pink=(p[...,0]>p[...,1]*1.35)&(L>90)
GINGER=[(0,'#1b1a2e'),(38,'#6e2d14'),(70,'#7a2f14'),(95,'#b8661f'),(125,'#e08a2a'),(150,'#eda83a'),(172,'#ebd3a2')]
for lo,c in GINGER:
    t=on&~pink&(L>=lo);p[t]=[int(c[i:i+2],16) for i in(1,3,5)]
print('cat lightness',sorted({int(v) for v in L[on]}))
save(p,on,48,42,'shop_cat')
