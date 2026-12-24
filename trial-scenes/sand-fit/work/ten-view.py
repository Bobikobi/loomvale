import os; os.environ.update(OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1')
import importlib.util,os,copy
os.environ.update(K='.86',TOP='.975',ONLY='600,780',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',LEV='1',GAIN='1',WB='.45')
s=importlib.util.spec_from_file_location('g','work/ten-go.py'); G=importlib.util.module_from_spec(s); s.loader.exec_module(G); X=G.X; np=X.np
from PIL import Image
import re,ast
from scipy.ndimage import uniform_filter
t=open('work/go2-.86.txt').read().splitlines(); Gm=ast.literal_eval(t[0])
def A(S,g):
    R=copy.deepcopy(G.rows)
    for h in('08:30','09:30','10:30','11:30'):
        G.scale(G.at(R,h),S)
        if g: G.at(R,h)['grade']=dict(G.at(R,h)['grade'],**{k:g[k] for k in('mat','gamma','contrast','sat','shadow','light')})
    return R
V={'A':A([.86,.94,.99],Gm),'B':A([.88,.92,.95],None),'C':A([.80,.86,.92],None)}
sp=importlib.util.spec_from_file_location('o','work/ten-opt.py'); O=importlib.util.module_from_spec(sp); sp.loader.exec_module(O)
H=O.solve(G,600,G.X.full(G.at(G.rows,'10:30')['grade']),[.80,.88,.95],Gm); print('D row',H); G.X.json.dump(H,open('work/ten-D-600.json','w')); V['D']=A([.80,.88,.95],H)
del V['B']
CR=[]
def rip(v,z): l=v@X.L*255; return np.median(np.sqrt(np.maximum(uniform_filter(l*l,9)-uniform_filter(l,9)**2,0))[z])
for sc,box in (('river',(820,100,1140,720)),('square',(640,560,1280,960))):
    a=X.grade(G.RAW[sc,600],X.grow(G.rows,600)); fr=[a]; z=a.max(-1)>=.9941
    for n,R in V.items():
        b=G.newframe(sc,600,R)[1]; dk=a.max(-1)<.5; la=a@X.L; lb=b@X.L; print('  luma darkest 2%% %.1f to %.1f, tenth %.1f to %.1f'%sum(((la[la<=np.percentile(la,q)].mean()*255,lb[la<=np.percentile(la,q)].mean()*255) for q in (2,10)),())); print('  darks move %.1f, their mean %.1f to %.1f'%(abs(b-a)[dk].mean()*255,a[dk].mean()*255,b[dk].mean()*255)); fr.append(b); print(sc,n,'burnt %.2f'%((b.max(-1)>=.9941).mean()*100),'ripple %.1f of %.1f'%(rip(b,z),rip(a,z)),{k:'%.0f'%(abs(b[y0:y1,x0:x1].reshape(-1,3).mean(0)-a[y0:y1,x0:x1].reshape(-1,3).mean(0)).max()*255) for k,(x0,y0,x1,y1) in G.BOX[sc].items()})
    x0,y0,x1,y1=box; CR.append([Image.fromarray((f[y0:y1,x0:x1]*255).round().astype('uint8')) for f in fr])
from PIL import ImageDraw,ImageFont
f=ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',20); N=['TODAY 10:00','A  grass held','C  light -20% red','D  sand pressed']; o=[0,1,3,2]
W=Image.new('RGB',(2580,830),'black'); d=ImageDraw.Draw(W)
for i,j in enumerate(o):
    W.paste(CR[0][j],(i*320,30)); d.text((i*320+6,3),N[j],fill='white',font=f); x=1300+(i%2)*640; y=30+(i//2)*400; W.paste(CR[1][j],(x,y)); d.rectangle((x,y,x+215,y+26),fill='black'); d.text((x+6,y+1),N[j],fill='white',font=f)
W.save('work/ten-choice.png')
