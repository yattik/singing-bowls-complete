#!/usr/bin/env python3
"""
Turn raw generated category icons into the optimised set the storefront serves.

Why this exists: the image generator outputs 2048x2048 fully-opaque PNGs that *paint a
fake checkerboard* around the artwork instead of using a real alpha channel, and puts the
line art on a beige disc. Shipping those as-is means ~4.5 MB per icon and a visible grey
checkerboard box behind every icon. This script:

  1. classifies the painted checkerboard (neutral grey/white) vs the artwork (warm beige
     disc + dark strokes),
  2. fits the beige disc from the artwork's area/centroid,
  3. rebuilds alpha from how far each pixel is driven from the disc colour toward the ink,
     so the strokes keep their anti-aliasing and the disc itself disappears,
  4. flattens the stroke colour (kills grey halos on soft edges),
  5. downscales and writes WebP.

Input : icon-sources/<name>.png     (git-ignored full-resolution originals)
Output: public/category-icons/<slug>.webp   (256x256, committed + deployed)

`<name>` may be either the taxonomy slug itself or the French label listed in LABEL_TO_SLUG.

Every category/sub-category slug in the taxonomy must end up with a file, otherwise the
tile renders a broken image — the script fails loudly if one is missing.

Usage:  python3 scripts/build-category-icons.py
Requires: pillow, numpy  (pip install pillow numpy)
"""

from __future__ import annotations

import os
import sys
import unicodedata

import numpy as np
from PIL import Image

SRC_DIR = "icon-sources"
OUT_DIR = "public/category-icons"
OUT_SIZE = 256
WEBP_QUALITY = 88

# Taxonomy slugs — must stay in sync with CATEGORY_GROUPS in
# src/app/products/product-catalog.ts (and the backend taxonomy.constants.ts).
SLUGS = [
    # categories
    "bowls", "jewelry_statues", "wellness", "sound_instruments",
    # Bols Tibétains
    "plain", "engraved", "full_moon", "lingam", "therapeutic",
    "large_volume", "bowls_other", "accessories",
    # Bijoux Sacrés & Statues
    "statues", "malas", "bracelets", "sacred_other",
    # Bien-être & Ayurveda
    "neti_pot", "tongue_scraper", "incense", "ayurvedic_oils", "wellness_other",
    # Instruments Sonores
    "gongs", "diapasons", "instruments_other",
]

# Convenience: the French headings used when generating, so freshly downloaded files can be
# dropped in without renaming.
LABEL_TO_SLUG = {
    "Bols Chantants Tibétains": "bowls",
    "Bijoux Sacrés & Statues": "jewelry_statues",
    "Rituels Ayurveda & Bien-être": "wellness",
    "Instruments Sonores": "sound_instruments",
    "Bols naturels (plain)": "plain",
    "Bols gravés (engraved)": "engraved",
    "Bols Full Moon": "full_moon",
    "Bols Lingam": "lingam",
    "Bols thérapeutiques (therapeutic)": "therapeutic",
    "Grands bols (large_volume)": "large_volume",
    "Autres (bowls_other)": "bowls_other",
    "Accessoires pour bols": "accessories",
    "Statues": "statues",
    "Malas": "malas",
    "Bracelets": "bracelets",
    "Autres (sacred_other)": "sacred_other",
    "Neti Pot": "neti_pot",
    "Gratte-langue": "tongue_scraper",
    "Encens naturels": "incense",
    "Huiles ayurvédiques": "ayurvedic_oils",
    "Autres (wellness_other)": "wellness_other",
    "Gongs": "gongs",
    "Diapasons": "diapasons",
    "Autres (instruments_other)": "instruments_other",
}


def norm(s: str) -> str:
    """macOS stores filenames decomposed (NFD); our literals are composed (NFC)."""
    return unicodedata.normalize("NFC", s)


def index_sources() -> dict[str, str]:
    """slug -> source path."""
    by_slug: dict[str, str] = {}
    lookup = {norm(k): v for k, v in LABEL_TO_SLUG.items()}

    for entry in os.listdir(SRC_DIR):
        if not entry.lower().endswith((".png", ".webp", ".jpg", ".jpeg")):
            continue
        stem = norm(os.path.splitext(entry)[0])
        slug = stem if stem in SLUGS else lookup.get(stem)
        if slug:
            by_slug[slug] = os.path.join(SRC_DIR, entry)
        else:
            print(f"  ! ignoring unrecognised source: {entry}")
    return by_slug


def extract(path: str) -> Image.Image:
    a = np.array(Image.open(path).convert("RGB")).astype(np.float64)
    r, b = a[..., 0], a[..., 2]
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]

    # Artwork is warm-tinted (the beige disc) or dark (the strokes); the fake
    # "transparency" checkerboard is strictly neutral, so r == b there.
    art = ((r - b) > 6) | (a.max(axis=2) < 150)
    if art.sum() < 1000:
        raise ValueError("could not separate artwork from background")

    ys, xs = np.nonzero(art)
    cy, cx = ys.mean(), xs.mean()
    radius = np.sqrt(art.sum() / np.pi)

    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    dist = np.sqrt((yy - cy) ** 2 + (xx - cx) ** 2)
    # Trim the disc's anti-aliased rim so no checkerboard bleeds into the result.
    inside = dist <= radius * 0.965

    ring = inside & (dist > radius * 0.80)          # disc colour, clear of the artwork
    disc_lum = float(np.median(lum[ring]))

    core = inside & (lum < disc_lum - 60)           # solid stroke interiors
    if core.sum() < 500:
        core = inside & (lum < disc_lum - 30)
    if core.sum() == 0:
        raise ValueError("no strokes found inside the disc")
    ink_rgb = np.median(a[core], axis=0)
    ink_lum = float(np.percentile(lum[core], 20))

    alpha = np.clip((disc_lum - lum) / max(disc_lum - ink_lum, 1e-6), 0, 1)
    alpha[~inside] = 0

    out = np.zeros((*a.shape[:2], 4), dtype=np.uint8)
    out[..., 0:3] = ink_rgb.round()                 # flat ink -> no grey fringing
    out[..., 3] = (alpha * 255).round()
    return Image.fromarray(out, "RGBA").resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)


def main() -> int:
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(here)

    if not os.path.isdir(SRC_DIR):
        print(f"ERROR: {SRC_DIR}/ not found. Put the generated originals there.")
        return 1

    os.makedirs(OUT_DIR, exist_ok=True)
    sources = index_sources()

    missing = [s for s in SLUGS if s not in sources]
    if missing:
        print("ERROR: no source image for these taxonomy slugs:")
        for s in missing:
            print(f"  - {s}")
        print("Every category/sub-category needs artwork or its tile shows a broken image.")
        return 1

    total = 0
    for slug in SLUGS:
        try:
            icon = extract(sources[slug])
        except ValueError as exc:
            print(f"ERROR: {slug}: {exc} (source: {sources[slug]})")
            return 1
        dest = f"{OUT_DIR}/{slug}.webp"
        icon.save(dest, "WEBP", quality=WEBP_QUALITY, method=6, exact=True)
        size = os.path.getsize(dest)
        total += size
        print(f"  {slug:20} -> {dest}  {size / 1024:5.1f} KB")

    print(f"\n{len(SLUGS)} icons, {total / 1024:.0f} KB total "
          f"({total / len(SLUGS) / 1024:.1f} KB avg), {OUT_SIZE}x{OUT_SIZE} WebP")
    return 0


if __name__ == "__main__":
    sys.exit(main())
