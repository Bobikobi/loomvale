import json,numpy as np
from PIL import Image
from scipy.optimize import least_squares
import importlib.util
s=importlib.util.spec_from_file_location('tl','work/ten-light.py'); TL=importlib.util.module_from_spec(s); s.loader.exec_module(TL); flat=TL.flat
import os
K=float(os.environ.get('K','.8')); TOP=float(os.environ.get('TOP','.965'))
L=np.array([.299,.587,.114]); im=lambda p:np.asarray(Image.open(p).convert('RGB'))/255
cd=lambda d:np.cos(np.radians(d)); sd=lambda d:np.sin(np.radians(d))
def sm(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def full(g):
    d=dict(k=1,mat=[1,0,0,0,1,0,0,0,1],gamma=1,contrast=0,sat=1,shadow=[0]*3,light=[0]*3,pool=0,water=[0,0,1,200,0]); d.update(g or {}); return d
def gmix(a,b,t):
    a,b=full(a),full(b); o={}
    for k in ('k','gamma','contrast','sat','pool'): o[k]=a[k]+(b[k]-a[k])*t
    for k in ('mat','shadow','light'): o[k]=[x+(y-x)*t for x,y in zip(a[k],b[k])]
    f=a['water'] if a['water'][0]>0 else b['water']; e=b['water'] if b['water'][0]>0 else a['water']
    o['water']=[a['water'][0]+(b['water'][0]-a['water'][0])*t]+[f[i]+(e[i]-f[i])*t for i in range(1,5)]; return o
def grow(rows,m):
    n=len(rows); i=max(k for k in range(n) if rows[k]['minute']<=m); a,b=rows[i],rows[(i+1)%n]
    return gmix(a.get('grade'),b.get('grade'),(m-a['minute'])/((b['minute']-a['minute'])%1440))
def water(c,v,w):
    if w[0]<=0: return v
    l=c@L; a=(c[...,0]-l)/.587; b=(l-c[...,2])/.587; q=a*a+b*b; n=np.sqrt(np.maximum(q,1e-7)); st=sm(.2025,.64,q/np.maximum(l*l,1e-5))
    W=sm(cd(35),cd(20),(a*cd(w[3])+b*sd(w[3]))/n)*(st+(1-st)*w[4]); near=sm(cd(60),cd(45),(a*cd(140)+b*sd(140))/n)
    foam=sm(.3,.42,l)*(1-sm(.0484,.09,q)); sh=w[4]*sm(.12,.18,l)*(1-sm(.0196,.04,q)); W=np.maximum(W,near*np.maximum(foam,sh))*sm(.000225,.0036,q)*w[0]
    lv=v@L; pale=sm(.3,.5,lv); gain=w[2]*(1-pale); warm=w[4]*pale*lv; cs,sn=cd(w[1])*gain,sd(w[1])*gain
    r=lv+.587*(cs*a-sn*b)+warm*.587*.35*cd(78); bl=lv-.587*(sn*a+cs*b)-warm*.587*.35*sd(78); g=(lv-.299*r-.114*bl)/.587
    return v+(np.clip(np.stack([r,g,bl],-1),0,1)-v)*W[...,None]
def grade(c,g,clip=True):
    lim=(lambda x:np.clip(x,0,1)) if clip else (lambda x:np.maximum(x,0)); v=lim(c@np.array(g['mat']).reshape(3,3).T)**(1/g['gamma'])
    s=np.where(v<1,v*v*(3-2*v),1+0*v); v=np.where(v<1,v+(s-v)*g['contrast'],1+(v-1)*(1-g['contrast']))
    l0=(v@L)[...,None]; v=l0+(v-l0)*g['sat']; l=np.clip(v@L,0,1)[...,None]; v=lim(v+np.array(g['shadow'])*(1-l)**2+np.array(g['light'])*l*l)
    return water(np.clip(c,0,1),v,g['water'])
def shoulder(v,k=K,top=TOP):
    mx=v.max(-1,keepdims=True); n=np.where(mx>k,k+(top-k)*(1-np.exp(-(mx-k)/(top-k))),mx); return v*n/np.maximum(mx,1e-6)
