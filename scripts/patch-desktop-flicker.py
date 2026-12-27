#!/usr/bin/env python3
"""Strip desktop flicker sources from src/index.css."""
from pathlib import Path
import re

p = Path('src/index.css')
c = p.read_text()
changed = False

# 1) Button filter:brightness strip (tactile section only)
start = c.find('/* Tactile Studio Hardware')
end = c.find('html[data-theme-mode="light"] .nm-card-tactile')
if start >= 0 and end > start:
    head, mid, tail = c[:start], c[start:end], c[end:]
    mid2 = re.sub(r'^\s*filter:\s*brightness\([^)]+\);\s*\n', '', mid, flags=re.M)
    mid2 = re.sub(r',\s*\n\s*filter 0\.18s ease', '', mid2)
    mid2 = re.sub(r'filter 0\.18s ease,\s*\n', '', mid2)
    if mid2 != mid:
        c = head + mid2 + tail
        changed = True
        print('btn filters stripped')

# 2) lyrics-line-row permanent will-change
c2, n = re.subn(
    r'(\.lyrics-line-row \{[^}]*?)\s*will-change:\s*transform,\s*opacity;\s*',
    r'\1',
    c,
    count=1,
    flags=re.S,
)
if n:
    c = c2
    changed = True
    print('removed lyrics-line-row will-change')

# 3) lyrics-word-sweep permanent will-change
c2, n = re.subn(
    r'(\.lyrics-word-sweep \{[^}]*?)\s*will-change:\s*transform;\s*',
    r'\1',
    c,
    count=1,
    flags=re.S,
)
if n:
    c = c2
    changed = True
    print('removed lyrics-word-sweep will-change')

# 4) Desktop modal/lyrics antiflicker block
marker = '/* MODAL_LYRICS_DESKTOP_ANTIFLICKER */'
if marker not in c:
    c += '''
/* MODAL_LYRICS_DESKTOP_ANTIFLICKER */
@media (hover: hover) and (pointer: fine) {
  .nm-lyrics-enter,
  .nm-lyrics-exit,
  .nm-player-enter,
  .nm-player-exit,
  .nm-modal-enter,
  .nm-modal-exit,
  .nm-drawer-enter,
  .nm-drawer-exit {
    -webkit-font-smoothing: antialiased;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
  }

  /* filter-based lyric entrance anims re-rasterize text every frame on desktop */
  [class*="lyric-anim-"] {
    filter: none !important;
  }

  .lyrics-line-row {
    will-change: auto;
  }
}
'''
    changed = True
    print('appended modal antiflicker block')

if not changed:
    print('no changes needed')
else:
    p.write_text(c)
    print('wrote', p, 'lines', c.count(chr(10)) + 1)
