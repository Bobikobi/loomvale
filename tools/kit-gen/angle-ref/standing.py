"""Does an animal's side view stand at the game's camera (30 degrees)? A drawing on its own grid, 1 pixel a cell, facing left.

  python3 tools/kit-gen/angle-ref/standing.py <drawing.png> <wolf|roe> <model.json of animals.py>

FEET: every foot is a low end of the outline from below. Front pair = the two most left, hind pair = the two most right (a hanging tail is not a foot: it ends well above).
 in each pair one foot stands higher than the other by spread x 0.5 (spread = left to right distance of the feet in the front view, from model.json), within 1 px.
BACK: the top of the back is a band of its own: between the near front and the near hind foot, going down from inside the outline, the tone holds and then changes by 8 L* or more.
 Seen level, the part of a round back that faces up is about 0.3 of its half height deep; from 30 degrees about 0.7. So the band must be 4 px deep or more, no deeper than half the trunk, in 70% of the columns. Exit 0 = pass, 1 = goes back."""
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
def L(a):
    v=a[...,:3]/255.; v=np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4); y=v@[.2126,.7152,.0722]; return np.where(y>.008856,116*np.cbrt(y)-16,903.3*y)
def feet(m,want):
    h,w=m.shape; bot=np.where(m.any(0),h-1-m[::-1].argmax(0),-1); out=[]; i=0
    while i<w:                                       # a leg from below = columns whose lowest rows go on without a step of 3; its foot is the lowest of them, and the outline steps up before its toes (left)
        j=i
        while j+1<w and abs(bot[j+1]-bot[j])<3: j+=1
        run=bot[i:j+1]; b=int(run.max()); lf=bot[i-1] if i else -1; at=np.nonzero(run>=b-1)[0]+i
        if j-i>=2 and lf<b and b>=h-1-want-4: out.append((float(at.mean()),b))
        i=j+1
    return out[:4] if len(out)==5 else out           # a fifth low end, the last to the right, is a hanging tail
def back(a,m,fx):
    l=L(a.astype(float)); x0,x1=int(round(fx[0]))+3,int(round(fx[1]))-3; ok=n=0; ds=[]
    for x in range(x0,x1+1):
        ys=np.nonzero(m[:,x])[0]; t=ys[0]; run=1
        while t+run<m.shape[0] and m[t+run,x]: run+=1
        v=ndi.median_filter(l[t+1:t+run-1,x],3,mode='nearest')  # inside the outline
        if len(v)<8: continue
        n+=1; half=len(v)//2; band=np.median(v[:3]); k=next((i for i in range(1,len(v)) if abs(v[i]-band)>=8),99); ds.append(k)
        ok+=4<=k<=half+1
    return ok/max(n,1),float(np.median(ds)) if ds else 0
def check(path,kind,mj):
    want=json.load(open(mj))[kind]['want']; a=np.asarray(Image.open(path).convert('RGBA')); m=a[...,3]>127; f=feet(m,want); r=dict(feet=[(x,int(b)) for x,b in f],want=want)
    if len(f)!=4: r.update(ok=False,why=f'{len(f)} feet found, not 4'); return r
    fr,hi=abs(f[0][1]-f[1][1]),abs(f[2][1]-f[3][1]); near=[max(p,key=lambda q:q[1])[0] for p in(f[:2],f[2:])]; s,d=back(a,m,near); r.update(front=fr,hind=hi,back_share=round(s,2),band=d)
    r['ok']=bool(abs(fr-want)<=1 and abs(hi-want)<=1 and s>=.7); return r
if __name__=='__main__':
    r=check(*sys.argv[1:4]); print(sys.argv[1],r); sys.exit(0 if r['ok'] else 1)
