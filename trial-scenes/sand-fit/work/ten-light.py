import json,math,sys
def day(e):
    t=min(1,max(0,(e-.52)/.32)); return t*t*(3-2*t)
def flat(rows,m):
    n=len(rows); i=max([k for k in range(n) if rows[k]['minute']<=m]); a,b=rows[i],rows[(i+1)%n]
    t=(m-a['minute'])/((b['minute']-a['minute'])%1440)
    mx=lambda x,y:x+(y-x)*t
    amb=[mx(p,q) for p,q in zip(a['amb'],b['amb'])]; sun=[mx(p,q) for p,q in zip(a['sun'],b['sun'])]
    el=mx(a['elev'],b['elev']); fill=mx(a['fill'],b['fill']); sh=mx(a['shift'],b['shift'])
    w=day(el); A=1+(.55-1)*w; S=1+.6*w; el2=el+(.7-el)*w
    amb=[x*A for x in amb]; sun=[x*S for x in sun]; mean=sum(sun)/3
    am=[x+fill*s/mean for x,s in zip(amb,sun)]
    return [round(x+s*(1-sh)*el2,3) for x,s in zip(am,sun)],round(w,2)
if __name__=='__main__':
    rows=json.load(open(sys.argv[1]))['worlds']['river']['rows']
    for m in range(450,1081,15): print('%02d:%02d'%divmod(m,60),*flat(rows,m))
