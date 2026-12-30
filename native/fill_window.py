#!/usr/bin/env python3
"""Turn the ui-preview host page into a full-window app host.

- data-height -> auto so the host sizes the surface from CSS (clientHeight)
  and tracks window resizes via its ResizeObserver.
- Override CSS: the surface fills 100% of the viewport; preview chrome
  (status header, footer, layer toggles) is hidden; no page overflow.
"""
import re
import sys

path = sys.argv[1]
with open(path) as f:
    html = f.read()

html = re.sub(r'data-height="[^"]*"', 'data-height="auto"', html)

override = """<style>
html, body { height: 100%; margin: 0; padding: 0; overflow: hidden; }
body { display: block; }
main { width: 100%; max-width: none; height: 100%; min-width: 0; padding: 0; display: block; }
header, footer, section, aside { display: none; }
#surface { height: 100%; margin: 0; border-radius: 0; outline: none; user-select: text; }
</style>"""

html = html.replace("</style>", "</style>" + override, 1)

with open(path, "w") as f:
    f.write(html)
