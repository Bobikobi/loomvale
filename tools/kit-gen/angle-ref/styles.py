"""The style pictures sent beside a solid: kit sprites cut to their drawing and enlarged 8 times on flat magenta, as the solid is.

  python3 tools/kit-gen/angle-ref/styles.py <sprite.png>...   (writes tools/kit-gen/angle-ref/style-<name>.png)
"""
import os, sys
from PIL import Image

for p in sys.argv[1:]:
    im = Image.open(p).convert("RGBA")
    im = im.crop(im.getbbox())
    im = im.resize((im.width * 8, im.height * 8), Image.NEAREST)
    out = Image.new("RGB", (im.width + 32, im.height + 32), (255, 0, 255))
    out.paste(im, (16, 16), im)
    out.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), "style-" + os.path.basename(p)))
