import os; os.environ.update(ONLY='600,780,900,960',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1')
import importlib.util,copy,json,sys
def load(n,p): s=importlib.util.spec_from_file_location(n,p); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
G=load('g','work/ten-go.py'); X=G.X; np=X.np
from PIL import Image,ImageDraw,ImageFont
from scipy.ndimage import uniform_filter
FONT=next(p for p in('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf') if os.path.exists(p))
S=np.array([.80,.88,.95]); KEYS=('mat','gamma','contrast','sat','shadow','light'); base=copy.deepcopy(G.rows)
# a row for 14:30, today's own numbers there: the afternoon's twin of 11:30 (13:00 less and more an hour and a half)
a,b=G.at(base,'13:00'),G.at(base,'16:00'); t=.5; mx=lambda p,q:[mx(x,y) for x,y in zip(p,q)] if isinstance(p,list) else p+(q-p)*t
u=lambda v:(np.array(v)/np.hypot(*v)).tolist(); r=dict(a,at='14:30',minute=870,L=mx(u(a['L']),u(b['L'])),grade=X.gmix(a['grade'],b['grade'],t))
for k in('elev','amb','sun','sl','sq','al','wall','spec','fill','shift'): r[k]=mx(a[k],b[k])
base.insert(base.index(b),r)
def pinned(c,g):   # red, green or blue pushed to the curve's own ceiling, whatever number that ceiling prints; that is what burnt means
    m=np.clip(c,0,1)@np.array(g['mat']).reshape(3,3).T; return (m.max(-1)>=1)|(X.grade(c,g).max(-1)>=.9941)
def src(sc,m,mf): return G.U(sc,mf)*np.array(X.flat(base,m)[0])/np.array(X.flat(base,mf)[0])
def solve(m,mf,cw,seed=3):
    g0=X.grow(base,m); rng=np.random.default_rng(seed); PA=[];PT=[];Bx=[];spec=[];DK=[]
    for sc in('river','square'):
        U=src(sc,m,mf); a=X.grade(np.clip(U,0,1),g0); l=a@X.L; z=pinned(U,g0)&G.mask(sc); z[:6]=z[-6:]=False; z[:,:6]=z[:,-6:]=False; M=G.mask(sc)
        ys,xs=np.nonzero(z); I=rng.permutation(len(ys))[:260]; o=np.arange(-4,5); idx=(ys[I][:,None,None]+o[None,:,None],xs[I][:,None,None]+o[None,None,:]); PA.append(U[idx].reshape(len(I),81,3)); PT.append((a[idx]@X.L).reshape(len(I),81).std(1))
        dk=U[(a.max(-1)<.5)&M]; DK.append(dk[rng.permutation(len(dk))[:2500]]); l2,l10=np.percentile(l[M],[2,10])
        sets=[(n,U[y0:y1,x0:x1].reshape(-1,3)) for n,(x0,y0,x1,y1) in G.BOX[sc].items() if n not in('sand','sand low','cloth','paving','dirt path')]+[('dark2',U[(l<=l2)&M]),('dark10',U[(l<=l10)&M])]
        for n,q in sets: q=q[rng.permutation(len(q))[:900]]; Bx.append(q); spec.append((X.grade(np.clip(q,0,1),g0).mean(0),1.1 if n[:4]=='dark' else 1.5 if n[:4]=='gras' or n in('path','crown','water') else 3.))
    P=np.concatenate(PA)*S; T=np.concatenate(PT); T=T*1.03; nP=len(P); ends=np.cumsum([0]+[len(x) for x in Bx]); B=np.concatenate(Bx)*S; DK=np.concatenate(DK); DT=X.grade(np.clip(DK,0,1),g0); w=np.sqrt(60/nP)
    pk=lambda x:dict(g0,mat=list(x[:9]),gamma=x[9],contrast=x[10],sat=x[11],shadow=list(x[12:15]),light=list(x[15:18])); m0=np.array(g0['mat']).reshape(3,3)/S
    HG=(lambda c:c[:,1]/c[:,0])(X.shoulder(X.grade(np.concatenate(PA).reshape(-1,3),g0,False)).reshape(nP,81,3).mean(1))
    lo=np.array([-1.6]*9+[.6,-.6,.6]+[-.2]*3+[-.35]*3); hi=np.array([3.]*9+[2.6,.5,1.6]+[.2]*3+[.35]*3); best=None
    def f(x,parts=False):
        g=pk(x); C=np.clip(P,0,1).reshape(-1,3); v=X.grade(C,g).reshape(nP,81,3); mm=(C@np.array(g['mat']).reshape(3,3).T).max(1).reshape(nP,81); v0=X.grade(C,g,False).max(1).reshape(nP,81); b=X.grade(np.clip(B,0,1),g); q=[]
        for i,(t_,tol) in enumerate(spec): d=(b[ends[i]:ends[i+1]].mean(0)-t_)*255; q.append(np.sign(d)*np.maximum(0,abs(d)-tol)*3+d*.05)
        dd=(X.grade(np.clip(DK*S,0,1),g)-DT)*255; c=v.mean(1)
        return np.concatenate(q+[(np.sign(dd)*np.maximum(0,abs(dd)-2)).ravel()*np.sqrt(60/dd.size)*3,np.maximum(0,T-(v@X.L).std(1))*255*.9*w,(np.maximum(0,mm-.99)*255*cw).ravel()*w/3,(np.maximum(0,v0-.985)*255*cw).ravel()*w/3,(c[:,1]/c[:,0]-HG)*30*w,(x-x0)*.1])
    for k,gam in((1,1.0),(.8,1.4),(.65,1.8)):
        x0=np.array((m0*k).ravel().tolist()+[g0['gamma']*gam,g0['contrast'],g0['sat']]+list(g0['shadow'])+list(g0['light'])); r=X.least_squares(f,np.clip(x0,lo+1e-6,hi-1e-6),bounds=(lo,hi),x_scale=.1,max_nfev=50); print('  %d start %.2f cost %.1f'%(m,k,r.cost),flush=True); best=r if best is None or r.cost<best.cost else best
    g=pk(best.x); return {k:np.round(g[k],3).tolist() for k in KEYS}
D={'600':solve(600,600,.25),'600s':solve(600,600,.9),'870':solve(870,900,.4),'960':solve(960,960,.4)}; json.dump(D,open('work/ten-E.json','w')); [print(k,v) for k,v in D.items()]
R=copy.deepcopy(base)
for h,k in(('08:30','600'),('09:30','600'),('10:30','600'),('11:30','600'),('14:30','870'),('16:00','960')): G.scale(G.at(R,h),S); G.at(R,h)['grade']=dict(G.at(R,h)['grade'],**D[k])
json.dump(R,open('work/ten-E-rows.json','w'))
def sd(l,z,q=9): return np.median(np.sqrt(np.maximum(uniform_filter(l*l,q)-uniform_filter(l,q)**2,0))[z])
CR={}
for m in(600,900,960):
    for sc,(x0,y0,x1,y1) in(('river',(820,100,1140,720)),('square',(640,560,1280,960))):
        U=G.U(sc,m); ga=X.grow(base,m); a=X.grade(np.clip(U,0,1),ga); e=np.array(X.flat(R,m)[0])/np.array(X.flat(base,m)[0]); gb=X.grow(R,m); b=X.grade(np.clip(U*e,0,1),gb); z=pinned(U,ga); zb=pinned(U*e,gb); la,lb=a@X.L*255,b@X.L*255
        print('%d:00 %s BURNT (at the ceiling) today %.2f%% new %.2f%% | printed 254 and up %.2f %.2f'%(m//60,sc,z.mean()*100,zb.mean()*100,(a.max(-1)>=.9941).mean()*100,(b.max(-1)>=.9941).mean()*100)); print('   grain %.1f to %.1f, in red alone %.1f to %.1f'%(sd(la,z),sd(lb,z),sd(a[...,0]*255,z),sd(b[...,0]*255,z)),'| darkest 2%% %.1f to %.1f, tenth %.1f to %.1f'%sum(((la[la<=np.percentile(la,q)].mean(),lb[la<=np.percentile(la,q)].mean()) for q in(2,10)),()))
        for n,(p,q,c,d) in G.BOX[sc].items(): A,B_=[v[q:d,p:c].reshape(-1,3)*255 for v in(a,b)]; print('   %-11s %s %s max %.1f'%(n,A.mean(0).round().astype(int),B_.mean(0).round().astype(int),abs(A.mean(0)-B_.mean(0)).max()))
        CR[m,sc]=[Image.fromarray((v[y0:y1,x0:x1]*255).round().astype('uint8')) for v in(a,b)]
# 10:00 as seat 24 asked: today, D as it was, the new curve mild and strong, four numbers each on the low river sand and the square's sand
old=json.load(open('work/ten-D-600.json')); g0=X.grow(base,600)
V=[('TODAY',None),('D as it was',old),('NEW, mild',D['600']),('NEW, strong',D['600s'])]; V=[(n,g0 if d is None else dict(g0,**d),np.ones(3) if d is None else S) for n,d in V]; fr={}
for sc,box in(('river','sand low'),('square','dirt path')):
    U=G.U(sc,600); x0,y0,x1,y1=G.BOX[sc][box]
    for n,g,sc_ in V:
        c=np.clip(U*sc_,0,1); v=X.grade(c,g); fr[sc,n]=v; w=(slice(y0,y1),slice(x0,x1)); m=(c@np.array(g['mat']).reshape(3,3).T)[w]; q=v[w]; r,gg,bl=q.reshape(-1,3).mean(0)*255; sdm=lambda l:np.sqrt(np.maximum(uniform_filter(l*l,9)-uniform_filter(l,9)**2,0))[w]
        k=sdm(v@X.L*255); kr=sdm(v[...,0]*255); print('10:00 %s sand, %s: grain %.1f (flattest tenth %.1f), red grain %.1f, at the ceiling R %.0f G %.0f B %.0f %%, colour %d %d %d, hue %.0f'%(sc,n,np.median(k),np.percentile(k,10),np.median(kr),*[((m[...,i]>=1)|(q[...,i]>=.9941)).mean()*100 for i in range(3)],r,gg,bl,60*(gg-bl)/(r-bl)))
    a=fr[sc,'TODAY']; la=a@X.L*255
    for n,g,_ in V[1:]:
        b=fr[sc,n]; lb=b@X.L*255; print('   ',n,{k:'%.1f'%(abs(a[y0:y1,x0:x1].reshape(-1,3).mean(0)-b[y0:y1,x0:x1].reshape(-1,3).mean(0)).max()*255) for k,(x0,y0,x1,y1) in G.BOX[sc].items()},'darks %.1f %.1f'%tuple(lb[la<=np.percentile(la,q)].mean()-la[la<=np.percentile(la,q)].mean() for q in(2,10)),'frame at the ceiling %.2f'%(pinned(G.U(sc,600)*(S if n!='TODAY' else 1),g).mean()*100))
f=ImageFont.truetype(FONT,20)
for name,hs in(('ten-E-pm.png',(900,960)),):
    W=Image.new('RGB',(1940,660*len(hs)),'black'); d=ImageDraw.Draw(W)
    for i,m in enumerate(hs):
        for j,lab in enumerate(('TODAY','NEW')): W.paste(CR[m,'river'][j],(j*330,i*660+30)); d.text((j*330+5,i*660+3),'%d:00 %s'%(m//60,lab),fill='white',font=f); W.paste(CR[m,'square'][j],(660+j*640,i*660+30)); d.text((665+j*640,i*660+3),'%d:00 %s'%(m//60,lab),fill='white',font=f)
    W.save('work/'+name)
W=Image.new('RGB',(4*330+20+2*640,860),'black'); d=ImageDraw.Draw(W)
for i,(n,_,_) in enumerate(V):
    im=lambda k,b:Image.fromarray((fr[k,n][b[1]:b[3],b[0]:b[2]]*255).round().astype('uint8')); W.paste(im('river',(820,100,1140,720)),(i*330,30)); d.text((i*330+5,3),'10:00 '+n,fill='white',font=f); x,y=1340+(i%2)*640,30+(i//2)*430; W.paste(im('square',(400,680,1040,1080)),(x,y)); d.text((x+5,y-27),n,fill='white',font=f)
W.save('work/ten-E-1000.png')
