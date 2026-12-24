import importlib.util,os,copy,sys
s=importlib.util.spec_from_file_location('l','work/ten-lib.py'); X=importlib.util.module_from_spec(s); s.loader.exec_module(X); np=X.np; json=X.json
rows=json.load(open('work/ten-base.json'))['worlds']['river']['rows']; at=lambda R,h:next(r for r in R if r['at']==h)
P={('river',600):'work/rented/ten/stills/river-1000-raw.png'}
for sc,m,d in [('river',540,'tenA'),('river',660,'tenA'),('river',780,'tenA'),('river',900,'pmA'),('river',960,'pmA'),('square',540,'tenB'),('square',600,'tenB'),('square',660,'tenB'),('square',780,'tenB'),('square',900,'pmB'),('square',960,'pmB')]:
    p=f'work/st-{d}/stills/{sc}-{m//60:02d}00-raw.png'
    if os.path.exists(p): P[sc,m]=p
ONLY=os.environ.get('ONLY'); RAW={k:X.im(p) for k,p in P.items() if not ONLY or str(k[1]) in ONLY.split(',')}
def U(sc,m):
    r=RAW[sc,m]; n=RAW.get((sc,780)); u=r.copy(); c=r>=.994
    if n is not None: e=np.array(X.flat(rows,m)[0])/np.array(X.flat(rows,780)[0]); return np.where(c,np.maximum(r,np.minimum(n*e,1.6)),r)
    k=(r[...,0]>=.994)&(r[...,1]>.5)&(r[...,1]<.97); u[...,0]=np.where(k,np.maximum(1,r[...,1]*1.33),r[...,0]); return u
def mask(sc):
    M=np.ones((1080,1920),bool); M[420:590,910:1005]=0
    if sc=='river': M[610:690,1410:1580]=0
    return M
BOX={'river':{'grass':(1450,330,1650,430),'grass left':(150,320,350,560),'crown':(1220,120,1390,230),'boulder':(860,400,915,455),'grey rock':(465,110,535,165),'path':(1700,850,1760,900),'water':(500,800,750,1000),'sand':(840,130,900,330),'sand low':(905,600,980,680)},'square':{'grass':(1090,560,1390,690),'paving':(660,300,900,420),'cloth':(210,95,365,160),'wall stone':(1120,780,1530,880),'grey pillar':(1510,960,1565,1060),'dirt path':(470,960,600,1070)}}
def fit(m,g0,S,n=7000,seed=1):
    from scipy.ndimage import uniform_filter
    LEV=float(os.environ.get('LEV','.93')); GAIN=float(os.environ.get('GAIN','1.1')); WB=float(os.environ.get('WB','.8')); lm=lambda v:np.stack([uniform_filter(v[...,i],15) for i in range(3)],-1)
    u=[];tg=[];wt=[];rng=np.random.default_rng(seed)
    for sc in('river','square'):
        F=U(sc,m); t=X.grade(np.clip(F,0,1),g0); sh=X.shoulder(X.grade(F,g0,False)); n=X.grade(RAW[sc,780],X.grow(rows,780)) if (sc,780) in RAW else X.im('work/rented/ten/stills/river-1300.png')
        b=X.sm(.80,.95,t.max(-1))[...,None]; T=np.clip((1-b)*sh+b*(lm(sh)*LEV+(n-lm(n))*GAIN),0,.985); M=mask(sc); I=rng.permutation(M.sum())[:7000]
        u.append(F[M][I]); tg.append(T[M][I]); wt.append((1-b+b*WB)[M][I])
    u=np.concatenate(u); tgt=np.concatenate(tg); w=np.concatenate(wt); S=np.array(S)
    x0=np.array((np.array(g0['mat']).reshape(3,3)/S).ravel().tolist()+[g0['gamma'],g0['contrast'],g0['sat']]+list(g0['shadow'])+list(g0['light']),float)
    lo=np.array([-1.3]*9+[.8,-.35,.7]+[-.12]*3+[-.2]*3); hi=np.array([2.2]*9+[1.9,.45,1.4]+[.14]*3+[.2]*3)
    pk=lambda x:dict(g0,mat=list(x[:9]),gamma=x[9],contrast=x[10],sat=x[11],shadow=list(x[12:15]),light=list(x[15:18]))
    f=lambda x:np.concatenate([((X.grade(np.clip(u*S,0,1),pk(x))-tgt)*w).ravel(),(x-x0)*.3])
    r=X.least_squares(f,np.clip(x0,lo+1e-6,hi-1e-6),bounds=(lo,hi),loss='soft_l1',f_scale=.02); G=pk(r.x)
    return {k:(np.round(v,3).tolist() if k not in('k','pool','water') else v) for k,v in G.items()}
def scale(r,S): r['amb']=[round(a*b,4) for a,b in zip(r['amb'],S)]; r['sun']=[round(a*b,4) for a,b in zip(r['sun'],S)]
def newframe(sc,m,R): e=np.array(X.flat(R,m)[0])/np.array(X.flat(rows,m)[0]); c=U(sc,m)*e; return np.clip(c,0,1),X.grade(np.clip(c,0,1),X.grow(R,m))
def report(R):
    worst={}
    for (sc,m) in sorted(RAW,key=lambda k:(k[1],k[0])):
        if m==780: continue
        a=X.grade(RAW[sc,m],X.grow(rows,m)); c,b=newframe(sc,m,R); br=lambda v:(v.max(-1)>=.9941).mean()*100
        print('%02d:00 %-6s burnt %.2f -> %.2f (light itself %.2f -> %.2f)'%(m//60,sc,br(a),br(b),br(RAW[sc,m]),br(c)))
        for n,(x0,y0,x1,y1) in BOX[sc].items():
            p=a[y0:y1,x0:x1].reshape(-1,3)*255; q=b[y0:y1,x0:x1].reshape(-1,3)*255; print('    %-11s'%n,p.mean(0).round().astype(int),q.mean(0).round().astype(int),'max %.1f'%abs(p.mean(0)-q.mean(0)).max(),'sd %.1f %.1f'%((p@X.L).std(),(q@X.L).std()))
if __name__=='__main__':
    S=[float(v) for v in sys.argv[1].split(',')]; R=copy.deepcopy(rows); Gm=fit(600,X.grow(rows,600),S)
    for h in('08:30','09:30','10:30','11:30'): scale(at(R,h),S); at(R,h)['grade']=dict(at(R,h)['grade'],**{k:Gm[k] for k in('mat','gamma','contrast','sat','shadow','light')})
    Ga=fit(960,X.grow(rows,960),S); scale(at(R,'16:00'),S); at(R,'16:00')['grade']=dict(at(R,'16:00')['grade'],**{k:Ga[k] for k in('mat','gamma','contrast','sat','shadow','light')})
    json.dump(R,open('work/ten-rows.json','w')); print(Gm); print(Ga); report(R)
    from scipy.ndimage import uniform_filter
    def ripple(v,z):
        l=v@X.L*255; sd=np.sqrt(np.maximum(uniform_filter(l*l,9)-uniform_filter(l,9)**2,0)); return np.median(sd[z])
    ref={}
    for (sc,m) in sorted(RAW,key=lambda k:(k[1],k[0])):
        a=X.grade(RAW[sc,m],X.grow(rows,m)); lum=uniform_filter(a@X.L,9)
        z=(a.max(-1)>=.9941)
        if m==780: continue
        b=newframe(sc,m,R)[1]; n=X.grade(RAW[sc,780],X.grow(rows,780)) if (sc,780) in RAW else X.im('work/rented/ten/stills/river-1300.png')
        print('%02d:00 %-6s ripple where burnt: today %.2f new %.2f, noon %.2f'%(m//60,sc,ripple(a,z),ripple(b,z),ripple(n,z)))
    for m in (510,525,555,570,630,645,690,720,840,870,930,990,1005):
        for sc in ('river','square'):
            if (sc,780) not in RAW: continue
            u=RAW[sc,780]*np.array(X.flat(rows,m)[0])/np.array(X.flat(rows,780)[0]); w=RAW[sc,780]*np.array(X.flat(R,m)[0])/np.array(X.flat(rows,780)[0])
            a=X.grade(np.clip(u,0,1),X.grow(rows,m)); b=X.grade(np.clip(w,0,1),X.grow(R,m)); k=a.max(-1)<.75; print('%02d:%02d %s burnt %.2f -> %.2f, darker colours move %.1f'%(m//60,m%60,sc,(a.max(-1)>=.9941).mean()*100,(b.max(-1)>=.9941).mean()*100,abs(a-b)[k].mean()*255))
