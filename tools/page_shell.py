"""Shared page shell for the static pages: header (nav) and footer taken from index.html."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")


def shell():
    h = open(os.path.join(WEB, "index.html")).read()
    head = h[:h.index('<main id="main">')]
    foot = h[h.index('<footer'):h.index('</footer>') + len('</footer>')] + "\n"
    return head, foot


def page(title, desc, body, script=None, current=None):
    head, foot = shell()
    import re
    head = re.sub(r"<title>.*?</title>", f"<title>{title}</title>", head)
    head = re.sub(r'<meta name="description" content=".*?">', f'<meta name="description" content="{desc}">', head)
    head = head.replace(' aria-current="page"', '')
    if current:
        head = head.replace(f'href="{current}"', f'href="{current}" aria-current="page"', 1)
    return head + body + foot + (f'<script type="module" src="{script}"></script>\n' if script else "") + "</body>\n</html>\n"
