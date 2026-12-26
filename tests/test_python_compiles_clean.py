"""v190: every Python file compiles without a SyntaxWarning (an invalid escape such as '\\/' in a bytes literal is a
warning today and a SyntaxError in a later Python)."""
import warnings

import pytest

from conftest import REPO

FILES = sorted(p for p in REPO.rglob('*.py') if not ({'private', '.git', 'node_modules', '.venv', 'venv'} & set(p.relative_to(REPO).parts)))


@pytest.mark.parametrize('path', FILES, ids=lambda p: str(p.relative_to(REPO)))
def test_compiles_without_a_syntax_warning(path):
    src = path.read_text(encoding='utf-8')
    with warnings.catch_warnings():
        warnings.simplefilter('error')
        compile(src, str(path), 'exec')
