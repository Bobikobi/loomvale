#!/usr/bin/env python3
"""look_numbers.py FRAME [FRAME...] TARGET: what a still is judged by, per image: chroma (Lab C*) mean and p90, lightness (L*) p1/p5/p95 and p5-p95 spread, hue spread (entropy of the
chroma-weighted hue histogram, a* spread), local contrast at 33 and 101 px, clarity (9 px high-pass energy) and the mean absolute Laplacian (not a bar: it reads hard pixel edges). Ratios to the last image (the target) are printed."""
import sys, json, numpy as np
from PIL import Image
from scipy import ndimage as ni
from skimage.color import rgb2lab
def six(p, size=(1920,1080)):
    im = Image.open(p).convert('RGB')
    if im.size != size: im = im.resize(size, Image.LANCZOS)
    L = rgb2lab(np.asarray(im, np.float32)/255)
    C = np.hypot(L[...,1], L[...,2]); l = L[...,0]
    lap = np.abs(ni.laplace(l)).mean()
    hp = np.abs(l - ni.uniform_filter(l, 9)).mean()
    a=L[...,1]; b=L[...,2]; hue=np.degrees(np.arctan2(b,a))%360
    hh,_=np.histogram(hue,bins=12,range=(0,360),weights=C); hh=hh/hh.sum(); ent=-(hh[hh>0]*np.log2(hh[hh>0])).sum()
    return dict(a_std=a.std(), hue_ent=ent, loc33=np.abs(l-ni.uniform_filter(l,33)).mean(), loc101=np.abs(l-ni.uniform_filter(l,101)).mean(), L_p1=np.percentile(l,1),
      C_mean=C.mean(), C_p90=np.percentile(C,90), L_p5=np.percentile(l,5), L_p95=np.percentile(l,95), L_spread=np.percentile(l,95)-np.percentile(l,5), lap=lap, hp9=hp)
if __name__=='__main__':
    ps = sys.argv[1:]; res = [six(p) for p in ps]
    keys = list(res[0])
    print('%-10s'%'', *['%12s'%k for k in keys])
    for p,r in zip(ps,res): print('%-10s'%p[-28:], *['%12.3f'%r[k] for k in keys])
    if len(res)>1:
        t=res[-1]
        for p,r in zip(ps[:-1],res[:-1]): print('ratio to target', p[-20:], *['%8s %.2f'%(k,r[k]/t[k]) for k in keys if k not in('L_p5','L_p95')])
