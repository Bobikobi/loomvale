"""The grey animals a drawer paints over: a wolf and a roe as plain 3D, seen by the game's camera, at their final size (1 cell = 1 drawn pixel).

  python3 tools/kit-gen/angle-ref/animals.py <out folder> [wolf|roe]      (numpy, scipy, Pillow; no Blender, about ten seconds)

Orthographic, 30 degrees from the horizon, what stands at its full height (DECISIONS 2026-12-07 and 2026-12-12): row = 0.5 * y - z, y toward the
viewer. It is the picture solids.py makes by scaling z by 1/cos(pitch). The shapes are distances (rods and eggs) met by rays along (0, 1, .5).
Writes solid-NAME.png (the side view on its grid), front-NAME.png, disc-NAME.png (on a flat disc), big-NAME.png (what the drawer gets, on magenta)
and model.json: the feet's left to right distance, the rows it asks of a side view (standing.py reads it) and the disc's pitch, 28 to 34 or the
model is wrong.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
K=.5; SS=3
def cap(p,a,b,ra,rb):                     # a rod with round ends, thick ra at a and rb at b
    a,b=np.array(a,float),np.array(b,float); d=b-a; t=np.clip(((p-a)@d)/(d@d),0,1); return np.linalg.norm(p-a-t[...,None]*d,axis=-1)-(ra+(rb-ra)*t)
def ell(p,c,r):                           # an egg
    r=np.array(r,float); q=p-np.array(c,float); k0=np.linalg.norm(q/r,axis=-1); k1=np.linalg.norm(q/r**2,axis=-1); return k0*(k0-1)/np.maximum(k1,1e-6)
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def join(ds,k):
    o=ds[0]
    for d in ds[1:]: o=smin(o,d,k)
    return o
# each animal: S = left to right distance of its feet; parts = name -> (grey, distance function). x grows to the tail, z up, y to the viewer (near side)
def leg(p,x0,z0,y0,knee,foot,y1,r0,r1,r2,paw):
    up=cap(p,(x0,y0,z0),(knee[0],y1,knee[1]),r0,r1); lo=cap(p,(knee[0],y1,knee[1]),(foot,y1,r2),r1,r2); pw=ell(p,(foot-paw[0]*.35,y1,paw[2]*.9),paw); return np.maximum(join([up,lo,pw],1.5),-p[...,2])
def wolf():
    S=14; h=S/2
    L=lambda x0,z0,s,knee,foot,r0,m=2.1: (lambda p:join([leg(p,x0,z0,s*4.3,knee,foot,s*h,r0,m,1.7,(3.1,2.3,1.8))],1))
    return S,(65,39),{
     'far front leg':(.42,L(20,19,-1,(16.5,10),15.5,4)),'far hind leg':(.42,L(43,20,-1,(42.5,10),38.5,4.6)),
     'tail':(.5,lambda p:join([cap(p,(51,0,25),(56,0,20.5),2.4,3.6),cap(p,(56,0,20.5),(60,0,13),3.7,3),cap(p,(60,0,13),(61.8,0,8),3,.8)],1.5)),
     'body':(.62,lambda p:join([ell(p,(22,0,23.2),(9.5,7.6,9.2)),ell(p,(34,0,23.6),(12,6.2,6)),ell(p,(45,0,23),(7.6,6.8,6.8)),cap(p,(17,0,22),(15.5,0,15.5),7,3.4),cap(p,(15.5,0,15.5),(16.5,0,10.5),3.2,.8)],2.5)),
     'near front leg':(.62,L(24,19,1,(25,10),23.5,4.3)),'near hind leg':(.62,L(46,20,1,(50.5,10),47.5,5)),
     'head':(.75,lambda p:join([ell(p,(10.5,0,18.5),(7,7.4,6.6)),cap(p,(7,0,15.8),(2.6,0,13.4),3.5,2.2),cap(p,(13,5.5,17),(15.5,7,12.5),2.6,.6)],2)),
     'ears':(.55,lambda p:np.minimum(cap(p,(13,5,23),(14.5,6,30.5),3.2,.4),cap(p,(8,-5,23),(7.5,-6,28.8),2.9,.4)))}
def roe():
    S=12; h=S/2
    L=lambda x0,z0,s,knee,foot,r0: (lambda p:leg(p,x0,z0,s*3.6,knee,foot,s*h,r0,1.45,1.05,(1.9,1.2,1.5)))
    return S,(53,60),{
     'far front leg':(.42,L(17,24,-1,(15,13),14.5,3.6)),'far hind leg':(.42,L(41,24,-1,(42,13),38,4.4)),
     'tail':(.7,lambda p:ell(p,(50,0,29.5),(2,1.8,3))),
     'body':(.62,lambda p:join([ell(p,(19,0,27),(8,6.4,8)),ell(p,(31,0,26.5),(12,6.2,7)),ell(p,(42,0,27.5),(7.6,6.6,7.8)),cap(p,(16,0,30),(12.5,0,40),5,3.8)],3.5)),
     'near front leg':(.62,L(21,23,1,(22,13),21.5,3.6)),'near hind leg':(.62,L(44,24,1,(48,13),46,4.6)),
     'head':(.75,lambda p:join([ell(p,(10.5,0,41.5),(6.6,6,6)),cap(p,(8,0,39.6),(2.6,0,37.8),3.8,2.3)],2.2)),
     'ears':(.55,lambda p:np.minimum(join([cap(p,(13.5,3.6,45),(17.5,7,49.5),1.7,2.9),cap(p,(17.5,7,49.5),(20.5,8.6,54),2.9,.6)],1),join([cap(p,(10.5,-3.6,46),(8.5,-6,48.5),1.7,2.7),cap(p,(8.5,-6,48.5),(7,-7,51.5),2.7,.6)],1)))}
def render(parts,view,W=90,H=90,disc=None,ox=12,cx=30):
    # screen cell (c,r): side view x=c-ox, front view x is across; row r -> z-K*y = G-r
    G=H-14; n=SS; c=(np.arange(W*n)+.5)/n-ox; r=(np.arange(H*n)+.5)/n; C,R=np.meshgrid(c,r); y=np.full(C.shape,45.)
    def pt(y):
        z=G-R+K*y
        if view=='side': return np.stack([C,y,z],-1)
        return np.stack([cx-y,C-(W/2-ox),z],-1)          # facing the viewer: the head comes nearest
    ds=lambda P:np.stack([f(P) for _,f in parts.values()]+([np.maximum(np.hypot(P[...,0]-disc[0],P[...,1])-disc[1],np.abs(P[...,2]+.5)-.5)] if disc else []))
    sh=C.shape; C,R,y=C.ravel(),R.ravel(),y.ravel(); C0,R0=C,R; live=np.arange(len(y))
    for _ in range(140):                                 # only the rays still on their way are read again
        C,R=C0[live],R0[live]; d=ds(pt(y[live])).min(0); go=d>.02; live=live[go]; y[live]-=d[go]*.85; live=live[y[live]>-45]
        if not len(live): break
    C,R,y=C0.reshape(sh),R0.reshape(sh),y.reshape(sh)
    P=pt(y); D=ds(P); hit=(D.min(0)<.3)&(y>-45); pid=np.where(hit,D.argmin(0),-1); e=.05
    N=np.stack([ds(P+np.eye(3)[i]*e).min(0)-ds(P-np.eye(3)[i]*e).min(0) for i in range(3)],-1); N/=np.linalg.norm(N,axis=-1,keepdims=True)+1e-9
    g=np.array([v[0] for v in parts.values()]+[.9]); lit=.42+.75*np.clip(N[...,2],-.35,1); s=g[pid]*lit
    names=list(parts); tb=np.isin(pid,[i for i,n in enumerate(names) if n=='body']); s=np.where(tb,np.where(N[...,2]>.7,.78,np.minimum(s,.48)),s)   # the top of the back, all that faces up more than 45 degrees, is one light band
    # hard px: a cell is drawn when half its samples are; it takes the commonest part and that part's middle tone
    pc=np.full((H,W),-1); sc=np.zeros((H,W)); yc=np.full((H,W),-99.)
    b=lambda a:a.reshape(H,n,W,n).transpose(0,2,1,3).reshape(H,W,-1)
    bp,bs,by=b(pid),b(s),b(y)
    for i in range(H):
        for j in range(W):
            q=bp[i,j]; o=q>=0
            if o.sum()*2>=len(q): v=np.bincount(q[o]).argmax(); pc[i,j]=v; sc[i,j]=np.median(bs[i,j][q==v]); yc[i,j]=np.median(by[i,j][q==v])
    return pc,sc,yc,G
def paint(pc,sc,yc):
    H,W=pc.shape; t=np.array([.16,.26,.36,.48,.62,.78]); g=t[np.abs(np.clip(sc,0,1)[...,None]-t).argmin(-1)]; o=np.zeros((H,W,4),np.uint8); m=pc>=0
    for _ in range(3): m&=~(~np.roll(m,1,1)&~np.roll(m,-1,1))   # no tip one px wide: it would come back in the drawing
    o[m]=np.stack([g*255]*3+[np.full(g.shape,255)],-1)[m].astype(np.uint8)
    for dy,dx in((0,1),(0,-1),(1,0),(-1,0)):              # a dark px where a nearer part ends over a farther one
        q=np.roll(yc,(dy,dx),(0,1)); w=np.roll(pc,(dy,dx),(0,1)); e=m&(w>=0)&(w!=pc)&(q-yc>2.2); o[e]=(26,26,26,255)
    rim=ndi.binary_dilation(m)&~m; o[rim]=(20,20,20,255); return o
def pitch(m):                                             # the ruler's rule: short axis over long axis of a flat round disc = sin(pitch), by second moments
    ys,xs=np.nonzero(m); w=np.sort(np.linalg.eigvalsh(np.cov(np.stack([xs,ys])))); return float(np.degrees(np.arcsin(np.sqrt(w[0]/w[1]))))
if __name__=='__main__':
    J={}; OUT=sys.argv[1].rstrip('/')+'/'; os.makedirs(OUT,exist_ok=True)
    for name,f in (('wolf',wolf),('roe',roe)):
        if len(sys.argv)>2 and name!=sys.argv[2]: continue
        S,(w,h),parts=f(); pc,sc,yc,G=render(parts,'side'); o=paint(pc,sc,yc); a=o[...,3]>0; ys,xs=np.nonzero(a); cut=o[ys.min():ys.max()+1,xs.min():xs.max()+1]; Image.fromarray(cut).save(f'{OUT}solid-{name}.png')
        fp,fs,fy,_=render(parts,'front'); fo=paint(fp,fs,fy); b=fo[...,3]>0; yy,xx=np.nonzero(b); Image.fromarray(fo[yy.min():yy.max()+1,xx.min():xx.max()+1]).save(f'{OUT}front-{name}.png')
        mid=30 if name=='wolf' else 29; dp,dsx,dy,_=render({},'side',disc=(mid,26)); top=dp>=0; full=render(parts,'side',disc=(mid,26)); Image.fromarray(paint(*full[:3])).save(f'{OUT}disc-{name}.png')
        k=20; W0,H0=(1536,1024) if name=='wolf' else (1200,1400); big=Image.new('RGBA',(W0,H0),(255,0,255,255)); s=Image.fromarray(cut); s=s.resize((s.width*k,s.height*k),0); big.alpha_composite(s,((W0-s.width)//2//k*k,(H0-s.height)//2//k*k)) if s.height<=H0 else print('TOO TALL',s.size); big.convert('RGB').save(f'{OUT}big-{name}.png')
        J[name]=dict(spread=S,want=S*K,cells=[cut.shape[1],cut.shape[0]],asked=[w,h],disc_pitch=round(pitch(top),1)); print(name,J[name])
    json.dump(J,open(OUT+'model.json','w'),indent=1)
