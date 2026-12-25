"""The rooms' draws of 22.12 brought to their pieces' sizes. Args: a folder with gen/raw/<name>-*.png, then names (none: all).
The object is cut from the magenta, area-reduced to the art grid, its cloth and sky set to their own ramps by lightness, and
written at 8 px a cell to fit/<name>.png; importSprite (dither off, ink edge on) takes it from there. window-night.py adds the night.
The stew and the tea on the counter come from the drawings their items were made from, read from the drafts cache beside the folder
(pnpm art:drafts fetch bddd4fc3f140b854 77c2d43ddd02722c): the same drawing at the size a bowl and a mug have beside a person.
Maru's lantern is the head of our own lantern post c6f4f8f118a9c582 with its chain, cut off the post, at the drawing's own cells."""
from PIL import Image
import numpy as np,glob,sys,os
S=sys.argv.pop(1).rstrip('/')+'/';os.makedirs(S+'fit',exist_ok=True)
P={'shop_window':(88,80,False),'runner':(96,256,False),'door_mat':(64,32,False),'pear_barrel':(40,50,True),
   'counter':(320,80,False),'hearth':(256,192,False),'mushroom_crate':(48,40,True),'flour_sack':(36,40,True),'potted_herb':(32,40,True),'scale':(44,40,True),
   'counter_stew':(32,28,True),'counter_tea':(32,28,True),'hanging_lantern':(20,40,True)}
LIB={'counter_stew':'bddd4fc3f140b854','counter_tea':'77c2d43ddd02722c','hanging_lantern':'c6f4f8f118a9c582'}
RED=['#5e1c28','#a8302f'];LINEN=['#7e5d3c','#a8834f','#d6ae62'];BLUE=['#1e2230','#333b4c','#4a5668'];SKY=['#7cc4ec','#c4ecf8']
hx=lambda c:np.array([int(c[i:i+2],16) for i in(1,3,5)],float)
def swap(px,mask,steps,cuts):
    """One material's pixels to its own ramp, by lightness: the cut points are percentiles of the material itself."""
    if not mask.any(): return
    L=px@np.array([.299,.587,.114]);q=np.percentile(L[mask],cuts);k=np.digitize(L,q)
    for i,c in enumerate(steps): px[mask&(k==i)]=hx(c)
def cloth(n,px,on):
    r,g,b=px[...,0],px[...,1],px[...,2]
    red=on&(r>1.55*g)&(r>1.45*b)&(r>70);blue=on&(b>r*1.15)&(b<150);sky=on&(b>r+12)&(b>165)
    if n=='door_mat': swap(px,on&(r<1.75*g)&(px@np.array([.299,.587,.114])>88),LINEN,[30,80])   # the tassels and the line
    if n=='runner': swap(px,red,RED,[25]);swap(px,blue,BLUE,[4,60])
    if n=='shop_window': swap(px,sky,SKY,[62])
for n,(w,h,keep) in P.items():
    if len(sys.argv)>1 and n not in sys.argv[1:]: continue
    f=S+f'../art-drafts/{LIB[n]}.png' if n in LIB else sorted(glob.glob(S+f'gen/raw/{n}-*'))[-1]
    a=np.asarray(Image.open(f).convert('RGB')).astype(float);r,g,b=a[...,0],a[...,1],a[...,2]
    m=~((r>150)&(b>150)&(g<110)&(np.abs(r-b)<90))
    if n=='counter_tea':                            # this one lies on grey with a lilac shadow under it: both are ground
        L=a@np.array([.299,.587,.114]);m=~((L>195)&(a.max(-1)-a.min(-1)<30)|(r>g+8)&(b>g+8)&(L>75))
    if n=='counter_stew': m[:270]&=b[:270]<110      # its two curls of steam are a few loose cells at this size: the bowl alone
    if n=='hanging_lantern': m[:,:425]=False;m[:330,:460]=False;m[:261]=False;m[800:]=False   # the post and its collar on the left, the hook above the chain, the foot below
    cols=np.where(m.sum(0)>4)[0];rows=np.where(m.sum(1)>4)[0];x0,x1,y0,y1=cols[0],cols[-1]+1,rows[0],rows[-1]+1
    iw,ih=w-2,h-2                                   # one art pixel all round for the ink edge
    if keep:
        k=min(iw/(x1-x0),ih/(y1-y0));iw,ih=round((x1-x0)*k),round((y1-y0)*k)
    print(n,os.path.basename(f),'object',x1-x0,y1-y0,'->',iw,ih)
    M=m[y0:y1,x0:x1].astype(float);A=a[y0:y1,x0:x1]
    red=lambda c:np.asarray(Image.fromarray(c.astype(np.float32)).resize((iw,ih),Image.BOX))
    al=red(M);px=np.stack([red(A[...,c]*M) for c in range(3)],-1)/np.maximum(al,1e-3)[...,None]
    out=np.zeros((h,w,3));out[:]=(255,0,255)
    ox=(w-iw)//2;oy=h-1-ih
    on=al>=(.25 if n=='door_mat' else .5)             # the mat's tassels are thinner than a cell
    cloth(n,px,on)
    o=out[oy:oy+ih,ox:ox+iw];o[on]=px[on]
    Image.fromarray(out.round().astype(np.uint8)).resize((w*8,h*8),0).save(S+f'fit/{n}.png')
