# D: hold the grass and the stone, keep the bright ground under the top, and give its grain back. One row of the grade, sought directly on patches.
import numpy as np,time
def solve(G,m,g0,S,Gm,secs=240):
    X=G.X; S=np.array(S); rng=np.random.default_rng(3); PA=[];PT=[];Bx=[];spec=[];DK=[]
    for sc in('river','square'):
        U=G.U(sc,m); a=X.grade(np.clip(U,0,1),g0); z=(a.max(-1)>=.9941)&G.mask(sc); z[:6]=z[-6:]=False; z[:,:6]=z[:,-6:]=False
        dk=U[(a.max(-1)<.5)&G.mask(sc)]; DK.append(dk[rng.permutation(len(dk))[:2500]]); la=a@X.L; l2,l10=np.percentile(la[G.mask(sc)],[2,10])
        for n,k in (('dark2',la<=l2),('dark10',la<=l10)): q=U[k&G.mask(sc)]; q=q[rng.permutation(len(q))[:1200]]; Bx.append(q); spec.append((sc,n,X.grade(np.clip(q,0,1),g0).mean(0),1.5))
        ys,xs=np.nonzero(z); I=rng.permutation(len(ys))[:260]; o=np.arange(-4,5)
        idx=(ys[I][:,None,None]+o[None,:,None],xs[I][:,None,None]+o[None,None,:]); PA.append(U[idx].reshape(len(I),81,3)); PT.append((a[idx]@X.L).reshape(len(I),81).std(1))
        for n,(x0,y0,x1,y1) in G.BOX[sc].items():
            if n in('sand','sand low','cloth','paving','dirt path'): continue
            q=U[y0:y1,x0:x1].reshape(-1,3); q=q[rng.permutation(len(q))[:900]]; Bx.append(q); spec.append((sc,n,X.grade(np.clip(q,0,1),g0).mean(0),1.5 if 'grass' in n or n in('path','crown','water') else (2.5 if sc=='river' else 5.5)))
    DK=np.concatenate(DK); DT=X.grade(np.clip(DK,0,1),g0); DS=DK*S
    P=np.concatenate(PA)*S; T=np.concatenate(PT); river=np.arange(len(T))<len(PT[0]); T=np.where(river,T*.97,T*.95); nP=P.shape[0]; ends=np.cumsum([0]+[len(b) for b in Bx]); B=np.concatenate(Bx)*S
    pk=lambda x:dict(g0,mat=list(x[:9]),gamma=x[9],contrast=x[10],sat=x[11],shadow=list(x[12:15]),light=list(x[15:18]))
    x0=np.array((np.array(Gm['mat']).reshape(3,3)*np.array([.86,.94,.99])/S).ravel().tolist()+[Gm['gamma'],Gm['contrast'],Gm['sat']]+Gm['shadow']+Gm['light'])
    lo=np.array([-1.6]*9+[.6,-.6,.6]+[-.2]*3+[-.35]*3); hi=np.array([3.]*9+[2.2,.5,1.5]+[.2]*3+[.35]*3)
    def f(x):
        g=pk(x); v=X.grade(np.clip(P,0,1).reshape(-1,3),g).reshape(nP,81,3); l=v@X.L
        b=X.grade(np.clip(B,0,1),g); r=[]
        for i,(_,n,t,tol) in enumerate(spec): d=(b[ends[i]:ends[i+1]].mean(0)-t)*255; r.append(np.sign(d)*np.maximum(0,abs(d)-tol)*3+d*.05)
        grain=np.maximum(0,T*1.12-l.std(1))*255*.35; top=np.maximum(0,np.sort(v.max(2),1)[:,-6]-.992)*255*.8
        # the bright ground keeps today's hue: red over green over blue in the noon picture's proportion
        c=v.mean(1); hue=(c[:,1]/c[:,0]-HG)*30
        dd=(X.grade(np.clip(DS,0,1),g)-DT)*255; r.append((np.sign(dd)*np.maximum(0,abs(dd)-2)).ravel()*np.sqrt(60/dd.size)*3)
        return np.concatenate([np.concatenate(r),grain*np.sqrt(60/nP)*2.2,top*np.sqrt(60/nP)*2,hue*np.sqrt(60/nP),(x-x0)*.15])
    HG=(lambda c:(c[:,1]/c[:,0]))(X.shoulder(X.grade(np.concatenate(PA).reshape(-1,3),g0,False)).reshape(nP,81,3).mean(1))
    best=None
    for start in (x0,np.r_[x0[:9],1.0,0.,x0[11:15],-.05,-.05,-.05]):
        r=X.least_squares(f,np.clip(start,lo+1e-6,hi-1e-6),bounds=(lo,hi),x_scale=.1,max_nfev=60); print('  try cost %.1f'%r.cost); best=r if best is None or r.cost<best.cost else best
    g=pk(best.x); return {k:(np.round(g[k],3).tolist()) for k in('mat','gamma','contrast','sat','shadow','light')}
