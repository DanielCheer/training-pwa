"""v191/v192: neither double-tap nor pinch zooms the app or the upload page (owner's call).

touch-action is not inherited and iOS decides zoom per touched element, so the rule has to reach every element
through the universal selector. `pan-x pan-y` allows only scrolling: no double-tap zoom, no pinch zoom. The
viewport tag also fixes the scale, which a home-screen web app honours."""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
RULE = re.compile(r'\*\s*,\s*\*::before\s*,\s*\*::after\s*\{[^}]*touch-action\s*:\s*pan-x\s+pan-y')
VIEWPORT = re.compile(r'<meta name="viewport" content="[^"]*maximum-scale=1[^"]*user-scalable=no')


def test_app_allows_only_panning():
    assert RULE.search((ROOT / 'styles.css').read_text(encoding='utf-8'))
    assert VIEWPORT.search((ROOT / 'index.html').read_text(encoding='utf-8'))


def test_upload_page_allows_only_panning():
    src = (ROOT / 'serve.py').read_text(encoding='utf-8')
    assert RULE.search(src)
    assert VIEWPORT.search(src)


def test_page_does_not_bounce():
    """v194: no rubber-band overscroll on the page (owner's call). `contain` still bounced on iOS; only `none` stops it."""
    css = (ROOT / 'styles.css').read_text(encoding='utf-8')
    rule = re.search(r'html\s*,\s*body\s*\{([^}]*)\}', css)
    assert rule and re.search(r'overscroll-behavior\s*:\s*none', rule.group(1))
