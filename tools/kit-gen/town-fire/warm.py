# python3 warm.py IN.png OUT.png MODE : ramp swap of the existing drawing (no pixel is added or moved): every pixel whose colour is a step of the
# cool `grey` or `stone` shared ramp (or the navy shadow #172a52) takes the colour of a warm shared ramp (linen, wood, bone, core earth) chosen by its own step; every other pixel is kept.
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
}
def run(src,dst,mode):
    m={h(k):h(v) for k,v in MODES[mode].items()}; m[h('#172a52')]=h('#3d2618'); m[h('#0f1c3b')]=h('#2a1810')
    im=Image.open(src).convert('RGBA'); px=im.load(); n=0
    for y in range(im.height):
        for x in range(im.width):
            r,g,b,a=px[x,y]
            if a and (r,g,b) in m: px[x,y]=m[(r,g,b)]+(a,); n+=1
    im.save(dst); return n
if __name__=='__main__': print(run(*sys.argv[1:4]),'pixels recoloured')
