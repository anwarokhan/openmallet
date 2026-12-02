"""Add ?v=<build id> to the site's own JS/CSS references so browsers pick up each deploy.

Run in CI only (the deploy workflow), after sync_web.py. It edits files in web/ in place,
so don't commit its output.
"""
import os, re, sys, pathlib

WEB = pathlib.Path(__file__).resolve().parent.parent / "web"
ver = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("GITHUB_SHA", "dev"))[:10]

PATTERNS = [
    re.compile(r'((?:src|href)="(?:\./)?assets/[^"?#]+\.(?:js|css))(")'),   # html tags
    re.compile(r'(from\s+"\./[^"?#]+\.js)(")'),                              # static imports
    re.compile(r'(import\(\s*"\./[^"?#]+\.js)(")'),                          # dynamic imports
    re.compile(r'(new URL\(\s*"\./[^"?#]+\.js)(")'),                         # workers
]

n = 0
for path in list(WEB.glob("*.html")) + list((WEB / "assets").rglob("*.js")):
    if "vendor" in path.parts:
        continue
    text = path.read_text(encoding="utf-8")
    new = text
    for pat in PATTERNS:
        new = pat.sub(lambda m: f"{m.group(1)}?v={ver}{m.group(2)}", new)
    if new != text:
        path.write_text(new, encoding="utf-8"); n += 1
print(f"stamped {n} files with v={ver}")
