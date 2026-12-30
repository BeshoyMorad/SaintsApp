"""Draws the app icon (gold Coptic cross in a halo on burgundy) and writes every size the PWA needs.
Run: python3 scripts/make-icons.py   (needs Pillow)"""
from PIL import Image, ImageDraw, ImageFilter
import os

BURGUNDY, DARK, GOLD, LIGHT = (122, 31, 61), (92, 21, 48), (201, 162, 75), (240, 214, 140)
S = 1024


def cross(d, cx, cy, r, color):
    """Coptic-style equal-armed cross: a plus whose four arms end in short T-bars, with a dot in each corner."""
    w = r * 0.30  # arm thickness
    L = r  # arm half-length
    d.rounded_rectangle([cx - w / 2, cy - L, cx + w / 2, cy + L], radius=w * 0.18, fill=color)
    d.rounded_rectangle([cx - L, cy - w / 2, cx + L, cy + w / 2], radius=w * 0.18, fill=color)
    t = w * 1.15  # end caps
    k = w * 0.34
    for dx, dy in ((0, -1), (0, 1), (1, 0), (-1, 0)):
        ex, ey = cx + dx * L, cy + dy * L
        if dx == 0:
            d.rounded_rectangle([ex - t, ey - k / 2, ex + t, ey + k / 2], radius=k / 2, fill=color)
        else:
            d.rounded_rectangle([ex - k / 2, ey - t, ex + k / 2, ey + t], radius=k / 2, fill=color)
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = cx + sx * (w * 1.0), cy + sy * (w * 1.0)
            d.ellipse([px - w * 0.22, py - w * 0.22, px + w * 0.22, py + w * 0.22], fill=color)


def art(size, safe):
    """safe = fraction of the canvas the artwork may use (maskable icons need a safe zone)."""
    img = Image.new("RGB", (S, S), BURGUNDY)
    # soft radial glow
    glow = Image.new("RGB", (S, S), DARK)
    m = Image.new("L", (S, S), 0)
    ImageDraw.Draw(m).ellipse([S * 0.12, S * 0.12, S * 0.88, S * 0.88], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(S * 0.12))
    img = Image.composite(Image.new("RGB", (S, S), (150, 44, 80)), img, m)
    d = ImageDraw.Draw(img)
    c = S / 2
    R = S * safe / 2
    d.ellipse([c - R, c - R, c + R, c + R], outline=GOLD, width=int(S * 0.012))
    d.ellipse([c - R * 0.93, c - R * 0.93, c + R * 0.93, c + R * 0.93], outline=(201, 162, 75, 90), width=int(S * 0.004))
    cross(d, c, c, R * 0.62, GOLD)
    return img.resize((size, size), Image.LANCZOS)


os.makedirs("docs/icons", exist_ok=True)
art(512, 0.80).save("docs/icons/icon-512.png")
art(192, 0.80).save("docs/icons/icon-192.png")
art(512, 0.56).save("docs/icons/icon-maskable-512.png")  # artwork inside the 80% safe circle
art(180, 0.72).save("docs/icons/apple-touch-icon.png")
art(64, 0.84).save("docs/icons/favicon.png")
print("icons written")
