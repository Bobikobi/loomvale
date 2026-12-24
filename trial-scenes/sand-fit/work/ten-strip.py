import subprocess,sys; subprocess.run([sys.executable,'work/ten-view.py'],check=True); sys.stdout.flush()
import os; os.environ.update(OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1')
import importlib.util,os,copy
os.environ.update(K='.86',TOP='.975',ONLY='900,960,780',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',LEV='1',GAIN='1',WB='.45')
s=importlib.util.spec_from_file_location('g','work/ten-go.py'); G=importlib.util.module_from_spec(s); s.loader.exec_module(G); X=G.X; np=X.np
from PIL import Image
import re,ast
from scipy.ndimage import uniform_filter
t=open('work/go2-.86.txt').read().splitlines(); Gm=ast.literal_eval(t[1])
def A(S,g):
    R=copy.deepcopy(G.rows)
    for h in('16:00',):
        G.scale(G.at(R,h),S)
        if g: G.at(R,h)['grade']=dict(G.at(R,h)['grade'],**{k:g[k] for k in('mat','gamma','contrast','sat','shadow','light')})
    return R
V={'A':A([.86,.94,.99],Gm),'B':A([.88,.92,.95],None),'C':A([.80,.86,.92],None)}
sp=importlib.util.spec_from_file_location('o','work/ten-opt.py'); O=importlib.util.module_from_spec(sp); sp.loader.exec_module(O)
H=O.solve(G,960,G.X.full(G.at(G.rows,'16:00')['grade']),[.80,.88,.95],Gm); print('D row',H); G.X.json.dump(H,open('work/ten-D-960.json','w')); V['D']=A([.80,.88,.95],H)
del V['B']
CR=[]
def rip(v,z): l=v@X.L*255; return np.median(np.sqrt(np.maximum(uniform_filter(l*l,9)-uniform_filter(l,9)**2,0))[z])
for sc,box in (('river',(820,100,1140,720)),('square',(640,560,1280,960))):
  for m in (900,960):
    a=X.grade(G.RAW[sc,m],X.grow(G.rows,m)); fr=[a]; z=a.max(-1)>=.9941; x0,y0,x1,y1=box; print(sc,m//60,'today burnt %.2f'%(z.mean()*100))
    for n,R in V.items():
        b=G.newframe(sc,m,R)[1]; dk=a.max(-1)<.5; la=a@X.L; lb=b@X.L; print('  luma darkest 2%% %.1f to %.1f, tenth %.1f to %.1f'%sum(((la[la<=np.percentile(la,q)].mean()*255,lb[la<=np.percentile(la,q)].mean()*255) for q in (2,10)),())); print('  darks move %.1f, their mean %.1f to %.1f'%(abs(b-a)[dk].mean()*255,a[dk].mean()*255,b[dk].mean()*255)); fr.append(b); print(' ',n,'burnt %.2f'%((b.max(-1)>=.9941).mean()*100),'grain %.1f of %.1f'%(rip(b,z),rip(a,z)),{k:'%.0f'%(abs(b[q:w,p_:e].reshape(-1,3).mean(0)-a[q:w,p_:e].reshape(-1,3).mean(0)).max()*255) for k,(p_,q,e,w) in G.BOX[sc].items()})
    CR.append([Image.fromarray((f[y0:y1,x0:x1]*255).round().astype('uint8')) for f in fr])
from PIL import ImageDraw,ImageFont
f=ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',20); N=['TODAY','A  grass held','C  light -20% red','D  sand pressed']; o=[0,1,3,2]
W=Image.new('RGB',(2560,2100),'black'); d=ImageDraw.Draw(W)
for r in (0,1):
    for i,j in enumerate(o): W.paste(CR[r][j],(r*1280+i*320,30)); d.text((r*1280+i*320+6,3),('15:00 ','16:00 ')[r]+N[j],fill='white',font=f); W.paste(CR[2+r][j],(i*640,680+30+r*440)); d.text((i*640+6,680+3+r*440),('15:00 ','16:00 ')[r]+N[j],fill='white',font=f)
W=W.crop((0,0,2560,1560)); W.save('work/ten-strip.png')
