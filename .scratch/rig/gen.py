"""threads for the overlay stills: foot px, per-row dx, the ground's mean and span under each foot (from the plate), keep-outs. OVERLAY ONLY, not the engine layer."""
import sys,json,math; sys.dont_write_bytecode=True; sys.path.insert(0,'.scratch')
import numpy as np
from PIL import Image
from grain import lab
L='game/dist/painted/valley-v1'
P=np.array(Image.open('.scratch/plate.png').convert('RGB')).astype(float)
sc=json.load(open(L+'/scene.json')); H,W=P.shape[:2]; M=np.zeros((H,W),bool)
for f,u in zip(sc['tiles']['grass']['mask'],sc['tiles']['units']):
    M[u['y']:u['y']+u['h'],u['x']:u['x']+u['w']]=np.array(Image.open(L+'/'+f).convert('L').resize((u['w'],u['h']),Image.NEAREST))>127
# painted-blades-core.ts hash / vnoise / fieldAt
def imul(a,b): return (a*b)&0xffffffff
def h_(a,b,s):
    h=(imul(a,374761393)+imul(b,668265263)+imul(s,2246822519))&0xffffffff
    h=imul(h^(h>>13),1274126177)
    return ((h^(h>>16))&0xffffffff)/4294967296
def vnoise(x,y,s):
    ix,iy=math.floor(x),math.floor(y); fx,fy=x-ix,y-iy; sx=fx*fx*(3-2*fx); sy=fy*fy*(3-2*fy)
    a,b,c,d=h_(ix,iy,s),h_(ix+1,iy,s),h_(ix,iy+1,s),h_(ix+1,iy+1,s)
    return a+(b-a)*sx+(c-a)*sy+(a-b-c+d)*sx*sy
def tall_at(x,y): ax,ay=x+64,y+64; return 0.7*vnoise(ax/150,ay/95,21)+0.3*vnoise(ax/55,ay/36,22)>=0.51
# keep-out: stones, dirt, daisies: not green (a* high) and not dark, inside the plate
lb=lab(P); C_=np.hypot(lb[...,1],lb[...,2]); K=((lb[...,1]>-1)&(lb[...,0]>35))|((C_<22)&(lb[...,0]>45))|((lb[...,0]>76)&(C_<42))
n=sum(np.roll(np.roll(K,i,0),j,1).astype(int) for i in (-1,0,1) for j in (-1,0,1))
K=K&(n>=4)
K=np.logical_or.reduce([np.roll(np.roll(K,i,0),j,1) for i in (-1,0,1) for j in (-1,0,1)])
for y0,rows in json.load(open(L+'/grass.json'))['keep']:   # the flower clumps' silhouettes
    for j,r in enumerate(rows):
        if r: K[y0+j,r[0]:r[1]+1]=True
np.save('.scratch/rig/keep.npy',K)
BOX=(250,200,1650,1300)   # art px round the camp
rng=np.random.default_rng(1); T=[]; dropped=0
cx,cy,hmax,curve,density=4,3,14,1.6,0.6
for gy in range(BOX[1],BOX[3],cy):
    for gx in range(BOX[0],BOX[2],cx):
        x=gx+int(rng.integers(cx)); y=gy+int(rng.integers(cy))
        r1=rng.random(); tall=tall_at(x,y); h=int(round(rng.uniform(8,hmax) if tall else rng.uniform(4,7)))
        c=float(rng.uniform(-1,1))*curve; rest=float(rng.uniform(-1,1)); u_r=float(rng.random())
        if not (0<=y<H and 0<=x<W and M[y,x]): continue
        if r1>density*(0.5+vnoise(x/17,y/17,9)): continue
        us=[r/max(1,h-1) for r in range(h)]
        dx=[int(round((c*(h/6)+rest*(h/14))*u*u)) for u in us]
        if any(K[y-r,min(W-1,max(0,x+dx[r]))] for r in range(h) if y-r>=0): dropped+=1; continue
        patch=P[max(0,y-2):y+3,max(0,x-2):x+3].reshape(-1,3); order=np.argsort(patch@[0.3,0.6,0.1])
        mean=patch.mean(0); span=patch[order[-8:]].mean(0)-patch[order[:8]].mean(0)
        T.append([x,y,dx,[round(float(v),1) for v in mean],[round(float(v),1) for v in span]])
# cover of the tall meadow (floor >=30%)
C=np.zeros((H,W),bool)
for x,y,dx,_,_ in T:
    for r,d in enumerate(dx):
        if y-r>=0 and 0<=x+d<W: C[y-r,x+d]=True
yy,xx=np.mgrid[BOX[1]:BOX[3]:4,BOX[0]:BOX[2]:4]
tm=[(int(a),int(b)) for a,b in zip(xx.ravel(),yy.ravel()) if M[b,a] and tall_at(int(a),int(b))]
cov_t=np.mean([C[b:b+4,a:a+4].mean() for a,b in tm]); cov_all=C[BOX[1]:BOX[3],BOX[0]:BOX[2]][M[BOX[1]:BOX[3],BOX[0]:BOX[2]]].mean()
print('threads',len(T),'dropped by keep-out',dropped,'cover tall %.0f%% all %.0f%%'%(100*cov_t,100*cov_all))
import os; os.makedirs('game/dist/_rig',exist_ok=True); json.dump(T,open('game/dist/_rig/threads.json','w'),separators=(',',':'))
x0,y0=605,568; a=P[y0:y0+357,x0:x0+639].copy(); a[K[y0:y0+357,x0:x0+639]&M[y0:y0+357,x0:x0+639]]=(255,0,255)
Image.fromarray(a.astype(np.uint8)).resize((1278,714),Image.NEAREST).save('.scratch/rig/keepmask.png')
