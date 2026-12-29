"""v190: every Python file compiles without a SyntaxWarning (an invalid escape such as '\\/' in a bytes literal is a
warning today and a SyntaxError in a later Python)."""
import warnings

import pytest

from conftest import REPO, repo_python_files

FILES = repo_python_files()   # v204: git's list (ignored folders such as private/ and .venv-form/ are not ours)


@pytest.mark.parametrize('path', FILES, ids=lambda p: str(p.relative_to(REPO)))
def test_compiles_without_a_syntax_warning(path):
    src = path.read_text(encoding='utf-8')
    with warnings.catch_warnings():
        warnings.simplefilter('error')
        compile(src, str(path), 'exec')
