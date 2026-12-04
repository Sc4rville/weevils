#!/usr/bin/env python3
"""The app's own faces, cut to what a page needs (src/fonts, docs/themes.md « Fonts »).

Every theme without a typeface of its own wears Adwaita Sans (GNOME's Inter, variable: every weight and optical size
the CSS asks for), and code and the terminal screen wear Noto Sans Mono. Both are SIL OFL 1.1. This writes, for each
face, a latin file (with the arrows, checks and keys the app's own strings use) and a latin-ext file, split by the
unicode-range in src/styles.css, so a browser fetches the second only for a word that needs it.

    python3 -m pip install fonttools brotli
    scripts/subset-fonts.py <AdwaitaSans-Regular.ttf> <AdwaitaSans-Italic.ttf> <NotoSansMono-Regular.ttf> <NotoSansMono-Bold.ttf> src/fonts

Sources: https://gitlab.gnome.org/GNOME/adwaita-fonts (release 51.0, Adwaita Sans 4.001) and
https://github.com/notofonts/latin-greek-cyrillic (Noto Sans Mono 2.014).
"""
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

# Keep in step with the unicode-range of each @font-face in src/styles.css.
LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
LATIN_EXT = 'U+0100-017F,U+0218-021B,U+0259,U+1E9E,U+20A0-20AB,U+20AD-20C0,U+2113'
SANS_EXTRA = 'U+2190-2199,U+21BA-21BB,U+2248,U+2260,U+2264-2265,U+2303-2304,U+2318,U+2325,U+232B,U+23CE,U+25A0-25A1,U+25B2-25BD,U+25C0-25C1,U+25CB,U+25CF,U+2605-2606,U+2713,U+2717,U+27F5-27F6'
MONO_EXTRA = 'U+2190-2199,U+2248,U+2260,U+2264-2265,U+2500-25FF'
# What a browser applies by itself, and the figures the app asks for (tabular-nums, lining-nums).
FEATURES = ['ccmp', 'locl', 'mark', 'mkmk', 'kern', 'liga', 'calt', 'tnum', 'pnum', 'lnum']


def codepoints(spec):
    out = set()
    for part in spec.split(','):
        a, _, b = part.removeprefix('U+').partition('-')
        out |= set(range(int(a, 16), int(b or a, 16) + 1))
    return out


def cut(src, dst, wanted):
    font = TTFont(src, recalcTimestamp=False)
    have = font.getBestCmap()
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = FEATURES
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=sorted(c for c in wanted if c in have))
    sub.subset(font)
    font.flavor = 'woff2'
    font.save(dst)


def main(sans, sans_italic, mono, mono_bold, out):
    latin, ext = codepoints(LATIN), codepoints(LATIN_EXT) - codepoints(LATIN)
    for style, src in (('normal', sans), ('italic', sans_italic)):
        cut(src, f'{out}/adwaita-sans-latin-{style}.woff2', latin | codepoints(SANS_EXTRA))
        cut(src, f'{out}/adwaita-sans-latin-ext-{style}.woff2', ext)
    for weight, src in ((400, mono), (700, mono_bold)):
        cut(src, f'{out}/noto-sans-mono-latin-{weight}-normal.woff2', latin | codepoints(MONO_EXTRA))
        cut(src, f'{out}/noto-sans-mono-latin-ext-{weight}-normal.woff2', ext)


if __name__ == '__main__':
    if len(sys.argv) != 6:
        sys.exit(__doc__)
    main(*sys.argv[1:])
