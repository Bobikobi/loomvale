# python3 warm.py IN.png OUT.png MODE [BELOW ROW] : ramp swap of the existing drawing (no pixel is added or moved): every pixel whose colour is a step of the
# cool `grey` or `stone` shared ramp (or the navy shadow #172a52) takes the colour of a warm shared ramp (linen, wood, bone, core earth) chosen by its own step; every other pixel is kept.
# With BELOW and ROW, the rows from ROW down take the mode BELOW: a fire bowl's iron keeps H and its stone pillar takes J.
import sys
from PIL import Image
h=lambda s:tuple(int(s[i:i+2],16) for i in (1,3,5))
GREY=['#1b1a2e','#3a3554','#5d6177','#8f94a8','#c6cad6','#f5f4ef']
STONE=['#1e2230','#333b4c','#4a5668','#6f7d8c','#9aa7b0','#d6ddd8']
LIN=['#44301f','#644a2e','#7e5d3c','#a8834f','#d6ae62','#ece0b4']
BONE=['#353030','#4e4942','#696353','#837c63','#9c9673','#b8b286']
WOOD=['#2a1810','#3d2618','#6e4226','#9e6b3c','#c99a5e','#ebd3a2']
MODES={
 # A: both cool ramps onto linen by step
 'A':{**{g:l for g,l in zip(GREY,LIN)},**{s:l for s,l in zip(STONE,LIN)}},
 # B: grey -> linen/bone mix, stone (the mids of the iron and the foot's shade) -> bone-linen
 'B':{GREY[0]:'#44301f',GREY[1]:'#644a2e',GREY[2]:BONE[2],GREY[3]:LIN[3],GREY[4]:LIN[4],GREY[5]:LIN[5],
      STONE[0]:'#44301f',STONE[1]:'#4e4942',STONE[2]:BONE[2],STONE[3]:BONE[3],STONE[4]:BONE[5],STONE[5]:LIN[5]},
 # C: like B, lighter foot: the lights of stone go to the core earth light #ebd3a2
 'C':{GREY[0]:'#3d2618',GREY[1]:'#644a2e',GREY[2]:'#7e5d3c',GREY[3]:LIN[3],GREY[4]:WOOD[4],GREY[5]:WOOD[5],
      STONE[0]:'#3d2618',STONE[1]:'#4e4942',STONE[2]:BONE[2],STONE[3]:BONE[3],STONE[4]:BONE[4],STONE[5]:WOOD[5]},

 # D: lighter, linen/wood lights for the foot, warm brown darks for the iron
 'D':{GREY[0]:'#3d2618',GREY[1]:'#644a2e',GREY[2]:LIN[2],GREY[3]:LIN[3],GREY[4]:WOOD[5],GREY[5]:LIN[5],
      STONE[0]:'#3d2618',STONE[1]:'#644a2e',STONE[2]:LIN[2],STONE[3]:LIN[3],STONE[4]:WOOD[4],STONE[5]:WOOD[5]},
 # E: like D, the iron's mids muted with bone
 'E':{GREY[0]:'#3d2618',GREY[1]:'#644a2e',GREY[2]:BONE[3],GREY[3]:LIN[3],GREY[4]:WOOD[5],GREY[5]:LIN[5],
      STONE[0]:'#3d2618',STONE[1]:'#4e4942',STONE[2]:BONE[2],STONE[3]:BONE[4],STONE[4]:WOOD[4],STONE[5]:WOOD[5]},

 # F: like E, the iron's dark and mid steps one step lighter in bone, the foot's top light the core white
 'F':{GREY[0]:'#3d2618',GREY[1]:BONE[2],GREY[2]:BONE[4],GREY[3]:LIN[3],GREY[4]:WOOD[5],GREY[5]:'#f5f4ef',
      STONE[0]:'#3d2618',STONE[1]:'#4e4942',STONE[2]:BONE[3],STONE[3]:BONE[5],STONE[4]:WOOD[4],STONE[5]:WOOD[5]},

 # G: like F (same hue family and iron), the foot's lights one step down (linen instead of the light wood and the core white) so the noon ratio lands near the old well
 'G':{GREY[0]:'#3d2618',GREY[1]:BONE[2],GREY[2]:BONE[4],GREY[3]:LIN[3],GREY[4]:LIN[4],GREY[5]:LIN[5],
      STONE[0]:'#3d2618',STONE[1]:'#4e4942',STONE[2]:BONE[3],STONE[3]:BONE[5],STONE[4]:LIN[3],STONE[5]:LIN[4]},

 # H: G with the stone's main light one step down in bone (measured G 0.797 at noon, above the 0.75-0.79 band)
 'H':{GREY[0]:'#3d2618',GREY[1]:BONE[2],GREY[2]:BONE[4],GREY[3]:LIN[3],GREY[4]:LIN[4],GREY[5]:LIN[5],
      STONE[0]:'#3d2618',STONE[1]:'#4e4942',STONE[2]:BONE[3],STONE[3]:BONE[4],STONE[4]:LIN[3],STONE[5]:LIN[4]},

 # J: a stone pillar beside the painted pillars of the ruins: every mid step in linen, so the shaded face is warm too (H's bone shade reads blue there:
 # green 15 under red on the west pillar of the arch at noon, the painted pillars 30 to 37). Two pairs of light steps meet in one linen step (grey 3 and 4, stone 4 and 5): the ramp has no more between its light and its top
 'J':{GREY[0]:'#3d2618',GREY[1]:LIN[1],GREY[2]:LIN[3],GREY[3]:LIN[4],GREY[4]:LIN[4],GREY[5]:LIN[5],
      STONE[0]:'#3d2618',STONE[1]:LIN[1],STONE[2]:LIN[2],STONE[3]:LIN[3],STONE[4]:LIN[4],STONE[5]:LIN[4]},

 # V: only the stray violet and blue left on a warmed shaft (a violet line down the right edge of the arch's east bowl), onto the shaft's own linen: its dark step and its mid step
 'V':{'#5b3373':LIN[0],'#275a99':LIN[2]},
}
def swap(mode):
    m={h(k):h(v) for k,v in MODES[mode].items()}; m[h('#172a52')]=h('#3d2618'); m[h('#0f1c3b')]=h('#2a1810')
    return m
def run(src,dst,mode,below=None,row=None):
    if (below is None)!=(row is None): raise SystemExit('BELOW and ROW come together: without ROW the whole picture would take BELOW, its iron bowl too')
    top=swap(mode); low=swap(below) if below else top
    im=Image.open(src).convert('RGBA'); px=im.load(); n=0
    for y in range(im.height):
        m=low if row is not None and y>=int(row) else top
        for x in range(im.width):
            r,g,b,a=px[x,y]
            if a and (r,g,b) in m: px[x,y]=m[(r,g,b)]+(a,); n+=1
    im.save(dst); return n
if __name__=='__main__': print(run(*sys.argv[1:6]),'pixels recoloured')
