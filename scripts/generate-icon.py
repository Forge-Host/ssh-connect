"""
SSH Connect – Logo-Generator (Forge-Host Design System)
Erzeugt icon.ico für Windows (256/128/64/48/32/16 px) und icon.png (512px).
"""

from PIL import Image, ImageDraw, ImageFilter
import os, math

# ── Palette (Forge-Host Design System) ─────────────────────────────────────
BG        = (10,  14,  26,  255)   # #0a0e1a  ink-950
SURFACE   = (26,  34,  56,  255)   # #1a2238  ink-800
BORDER    = (36,  53,  85,  255)   # #243555  line
BRAND     = (76,  91,  191, 255)   # #4c5bbf  brand-600
BRAND_D   = (58,  71,  168, 255)   # #3a47a8  brand-700
BRAND_S   = (100, 112, 204, 255)   # #6470cc  brand-500
BRAND_XS  = (138, 148, 216, 255)   # #8a94d8  brand-400
WHITE     = (255, 255, 255, 255)

def add_glow(img: Image.Image, cx: int, cy: int, r: int, color_rgb, strength: int = 45) -> Image.Image:
    """Soft radial glow via gaussian blur."""
    layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*color_rgb[:3], strength))
    layer = layer.filter(ImageFilter.GaussianBlur(r * 0.55))
    return Image.alpha_composite(img, layer)

def round_cap(draw: ImageDraw.ImageDraw, pt, r: int, color):
    """Draw a circle at a line endpoint for round caps."""
    draw.ellipse([pt[0]-r, pt[1]-r, pt[0]+r, pt[1]+r], fill=color)

def create_logo(px: int) -> Image.Image:
    """Render the logo at px × px (RGBA)."""
    RENDER = px * 2          # 2× supersample for anti-aliasing
    S = RENDER / 256.0       # scale factor

    img = Image.new('RGBA', (RENDER, RENDER), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    corner_r = int(56 * S)

    # ── 1. Background ──────────────────────────────────────────────────────
    draw.rounded_rectangle([0, 0, RENDER-1, RENDER-1],
                           radius=corner_r, fill=BG)

    # ── 2. Soft glow halo (brand color, centre of canvas) ─────────────────
    img = add_glow(img, RENDER//2, RENDER//2, int(90 * S), BRAND[:3], strength=35)
    draw = ImageDraw.Draw(img)

    # ── 3. Inner terminal card ─────────────────────────────────────────────
    mg = int(28 * S)
    cr = int(18 * S)
    draw.rounded_rectangle([mg, mg, RENDER-mg, RENDER-mg],
                           radius=cr, fill=SURFACE)

    # ── 4. Title-bar stripe ────────────────────────────────────────────────
    bar_h  = int(34 * S)
    bar_bg = (15, 21, 36, 255)   # slightly darker than SURFACE
    draw.rounded_rectangle([mg, mg, RENDER-mg, mg + bar_h],
                           radius=cr, fill=bar_bg)
    # square off the bottom corners of the bar
    draw.rectangle([mg, mg + cr, RENDER-mg, mg + bar_h], fill=bar_bg)

    # Three dots (brand family)
    dot_y = mg + bar_h // 2
    dot_r = max(3, int(5 * S))
    x0    = mg + int(14 * S)
    for i, col in enumerate([BRAND_XS, BRAND_S, BRAND]):
        cx = x0 + i * int(14 * S)
        draw.ellipse([cx-dot_r, dot_y-dot_r, cx+dot_r, dot_y+dot_r], fill=col)

    # ── 5. ">" chevron ─────────────────────────────────────────────────────
    content_top = mg + bar_h + int(18 * S)
    content_cx  = mg + (RENDER - 2*mg) // 2 - int(10 * S)
    content_cy  = content_top + (RENDER - mg - content_top) // 2 - int(8 * S)

    lw     = max(3, int(13 * S))
    chev_h = int(72 * S)
    chev_w = int(42 * S)

    top_pt = (content_cx - chev_w//2, content_cy - chev_h//2)
    tip_pt = (content_cx + chev_w//2, content_cy)
    bot_pt = (content_cx - chev_w//2, content_cy + chev_h//2)

    draw.line([top_pt, tip_pt], fill=BRAND,   width=lw)
    draw.line([tip_pt, bot_pt], fill=BRAND,   width=lw)

    cap_r = lw // 2
    for pt in [top_pt, tip_pt, bot_pt]:
        round_cap(draw, pt, cap_r, BRAND)

    # ── 6. Cursor block "_" ────────────────────────────────────────────────
    gap      = int(10 * S)
    cur_x1   = content_cx + chev_w//2 + gap
    cur_x2   = cur_x1 + int(36 * S)
    cur_y    = content_cy + int(26 * S)
    cur_h    = max(2, int(7 * S))
    draw.rectangle([cur_x1, cur_y, cur_x2, cur_y + cur_h], fill=BRAND_S)

    # blinking-cursor glow
    img = add_glow(img,
                   (cur_x1 + cur_x2) // 2,
                   cur_y + cur_h // 2,
                   int(18 * S), BRAND_S[:3], strength=60)
    draw = ImageDraw.Draw(img)

    # ── 7. Border ──────────────────────────────────────────────────────────
    bw = max(1, int(2 * S))
    draw.rounded_rectangle([bw//2, bw//2, RENDER-1-bw//2, RENDER-1-bw//2],
                           radius=corner_r, outline=BORDER, width=bw)

    # ── 8. Downscale (LANCZOS → crisp edges) ──────────────────────────────
    return img.resize((px, px), Image.LANCZOS)


def main():
    os.makedirs('build', exist_ok=True)
    os.makedirs('src/renderer/icons', exist_ok=True)

    sizes = [256, 128, 64, 48, 32, 16]
    print("Generiere Logo ...")
    images = [create_logo(s) for s in sizes]

    # ── ICO (alle Größen, für Windows App-Icon) ────────────────────────────
    ico_path = 'build/icon.ico'
    images[0].save(
        ico_path,
        format='ICO',
        append_images=images[1:],
        sizes=[(s, s) for s in sizes]
    )
    print(f"  OK {ico_path}  ({', '.join(str(s) for s in sizes)} px)")

    # ── PNG 512px (für Renderer / Tray) ───────────────────────────────────
    big = create_logo(512)
    png_path = 'src/renderer/icons/icon.png'
    big.save(png_path, format='PNG')
    print(f"  OK {png_path}  (512 px)")

    print("\nFertig!")


if __name__ == '__main__':
    main()
