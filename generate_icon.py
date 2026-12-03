import os
import math
from PIL import Image, ImageDraw

size = 512
img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

# Outer circle / rounded rectangle background with gradient
cx, cy = size // 2, size // 2
radius = 230

# Draw subtle outer glow
for r in range(radius + 15, radius, -1):
    alpha = int(40 * (1 - (r - radius) / 15))
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(99, 102, 241, alpha))

# Radial gradient background
for r in range(radius, 0, -1):
    factor = r / radius
    # Gradient from rich indigo (#4f46e5) at center to dark slate (#0f172a) at edge
    r_val = int(15 + (79 - 15) * (1 - factor))
    g_val = int(23 + (70 - 23) * (1 - factor))
    b_val = int(42 + (229 - 42) * (1 - factor))
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(r_val, g_val, b_val, 255))

# Outer neon ring (Cyan / Violet)
ring_w = 8
for w in range(ring_w):
    draw.ellipse(
        (cx - radius + w, cy - radius + w, cx + radius - w, cy + radius - w),
        outline=(56, 189, 248, 220 - w * 20)
    )

# Studio Camera Body
cam_w, cam_h = 240, 160
cam_x0 = cx - cam_w // 2 - 25
cam_y0 = cy - cam_h // 2
cam_x1 = cam_x0 + cam_w
cam_y1 = cam_y0 + cam_h
corner_r = 28

draw.rounded_rectangle([cam_x0, cam_y0, cam_x1, cam_y1], radius=corner_r, fill=(24, 24, 38, 255), outline=(129, 140, 248, 240), width=6)

# Studio Lens (Circular center)
lens_cx = cam_x0 + 95
lens_cy = cy
lens_r = 55
draw.ellipse((lens_cx - lens_r, lens_cy - lens_r, lens_cx + lens_r, lens_cy + lens_r), fill=(10, 12, 20, 255), outline=(56, 189, 248, 255), width=7)

# Inner lens reflection rings
draw.ellipse((lens_cx - 36, lens_cy - 36, lens_cx + 36, lens_cy + 36), fill=(18, 24, 42, 255), outline=(99, 102, 241, 180), width=4)
draw.ellipse((lens_cx - 20, lens_cy - 20, lens_cx + 20, lens_cy + 20), fill=(56, 189, 248, 230))
# Lens specular gleam
draw.ellipse((lens_cx - 28, lens_cy - 28, lens_cx - 14, lens_cy - 14), fill=(255, 255, 255, 220))

# Right camera prism / projector triangle
tri_x0 = cam_x1 + 10
tri_y0 = cy - 65
tri_x1 = cam_x1 + 75
tri_y1 = cy - 40
tri_x2 = cam_x1 + 75
tri_y2 = cy + 40
tri_x3 = cam_x1 + 10
tri_y3 = cy + 65

draw.polygon([(tri_x0, tri_y0), (tri_x1, tri_y1), (tri_x2, tri_y2), (tri_x3, tri_y3)], fill=(24, 24, 38, 255), outline=(129, 140, 248, 240))

# Live broadcast REC dot on camera top
rec_cx = cam_x1 - 32
rec_cy = cam_y0 + 32
# glow
draw.ellipse((rec_cx - 16, rec_cy - 16, rec_cx + 16, rec_cy + 16), fill=(239, 68, 68, 80))
draw.ellipse((rec_cx - 10, rec_cy - 10, rec_cx + 10, rec_cy + 10), fill=(239, 68, 68, 255))
draw.ellipse((rec_cx - 4, rec_cy - 4, rec_cx + 4, rec_cy + 4), fill=(255, 255, 255, 200))

# Save PNG
img.save('icon.png', format='PNG')
print("Saved icon.png")

# Save ICO with multiple standard Windows sizes
sizes = [(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
img.save('icon.ico', format='ICO', sizes=sizes)
print("Saved icon.ico with sizes:", sizes)
