"""v191: double-tapping anywhere must not zoom the app or the upload page.

touch-action is not inherited and iOS decides double-tap zoom from the tapped element, so the opt-out has to
reach every element through the universal selector, not only html/body."""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
RULE = re.compile(r'\*\s*,\s*\*::before\s*,\s*\*::after\s*\{[^}]*touch-action\s*:\s*manipulation')


def test_app_stylesheet_opts_every_element_out_of_double_tap_zoom():
    assert RULE.search((ROOT / 'styles.css').read_text(encoding='utf-8'))


def test_upload_page_opts_every_element_out_of_double_tap_zoom():
    assert RULE.search((ROOT / 'serve.py').read_text(encoding='utf-8'))
