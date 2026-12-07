import glob
import os
import numpy as np
from PIL import Image, ImageDraw

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
IMAGEN_DIR = os.path.join(BASE_DIR, 'imagen')

candidates = []
for ext in ('*.webp', '*.png', '*.jpg', '*.jpeg'):
    candidates.extend(glob.glob(os.path.join(IMAGEN_DIR, ext)))

if not candidates:
    raise FileNotFoundError(f'No source image found inside {IMAGEN_DIR}')

src_path = sorted(candidates)[0]
im = Image.open(src_path).convert('RGBA')
arr = np.array(im)

# Isolate the dark lens perimeter (ignoring light drop shadow / white backdrop)
dark = np.all(arr[:, :, :3] < 60, axis=2)
ys, xs = np.where(dark)
if len(xs) > 0 and len(ys) > 0:
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    cx = (x0 + x1) / 2.0
    cy = (y0 + y1) / 2.0
    rad = min((x1 - x0) / 2.0, (y1 - y0) / 2.0) - 1.5

    # Supersample mask 4x for ultra-clean anti-aliased edge
    scale = 4
    w, h = im.size
    mask_hi = Image.new('L', (w * scale, h * scale), 0)
    mdraw = ImageDraw.Draw(mask_hi)
    mdraw.ellipse(
        (
            (cx - rad) * scale,
            (cy - rad) * scale,
            (cx + rad) * scale,
            (cy + rad) * scale,
        ),
        fill=255,
    )
    mask = mask_hi.resize((w, h), Image.Resampling.LANCZOS)
    im.putalpha(mask)

    crop_box = (
        max(0, int(round(cx - rad - 4))),
        max(0, int(round(cy - rad - 4))),
        min(w, int(round(cx + rad + 4))),
        min(h, int(round(cy + rad + 4))),
    )
    cropped = im.crop(crop_box)
else:
    cropped = im

size = 512
canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
inner_size = 492
resized = cropped.resize((inner_size, inner_size), Image.Resampling.LANCZOS)
offset = (size - inner_size) // 2
canvas.paste(resized, (offset, offset), resized)

png_out = os.path.join(BASE_DIR, 'icon.png')
ico_out = os.path.join(BASE_DIR, 'icon.ico')
canvas.save(png_out, format='PNG')
print('Saved:', png_out)

sizes = [(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
canvas.save(ico_out, format='ICO', sizes=sizes)
print('Saved:', ico_out, 'sizes:', sizes)

mobile_icon = os.path.join(BASE_DIR, 'mobile_app', 'res', 'drawable', 'ic_launcher.png')
if os.path.isdir(os.path.dirname(mobile_icon)):
    canvas.save(mobile_icon, format='PNG')
    print('Saved:', mobile_icon)
