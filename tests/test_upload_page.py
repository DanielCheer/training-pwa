"""v173: serve.py's video upload page (GET /upload) takes the app's palette and prints file names as text.

- Every colour on the page is the value of a styles.css :root token (the page cannot load styles.css: it is
  served by itself, so it carries the values; this keeps them in step with the theme).
- Its text and its button meet WCAG AA on their backgrounds.
- S8: a picked file's name goes through textContent. The page's own script runs under Node with a stub DOM
  and a file named like markup; the name must arrive as text and no markup may be parsed."""
import json
import re
import shutil
import subprocess

import pytest

from conftest import REPO

import serve

PAGE = serve.UPLOAD_PAGE.decode('ascii')
CSS = PAGE[PAGE.index('<style>') + 7:PAGE.index('</style>')]


def root_tokens():
    """The tokens with a plain colour in light mode (v207: light-dark(light, dark); the page is light only until v218)."""
    css = (REPO / 'styles.css').read_text(encoding='utf-8')
    root = css[css.index(':root{'):css.index('\n}', css.index(':root{'))]
    return {m.group(1): m.group(2).upper() for m in re.finditer(r'--([a-z0-9-]+):\s*(?:light-dark\()?(#[0-9A-Fa-f]{6})\b', root)}


def rules():
    body = re.sub(r'/\*.*?\*/', '', CSS, flags=re.S)
    return {sel.strip(): decl for sel, decl in re.findall(r'([^{}]+)\{([^}]*)\}', body)}


def lum(hx):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (int(hx[i:i + 2], 16) for i in (1, 3, 5))
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def colour(decl, prop):
    m = re.search(r'(?:^|;)' + prop + r':(#[0-9A-Fa-f]{6})', decl)
    assert m, (prop, decl)
    return m.group(1).upper()


def test_every_colour_is_a_theme_token_value():
    values = set(root_tokens().values())
    used = {h.upper() for h in re.findall(r'#[0-9A-Fa-f]{6}\b', PAGE)}
    assert used, 'the page names its colours'
    assert used <= values, 'colours on the upload page that are not a styles.css token value: %s' % sorted(used - values)
    assert re.search(r'<meta name="theme-color" content="%s">' % root_tokens()['ground'], PAGE, re.I)
    assert '<meta name="color-scheme" content="light">' in PAGE


def test_text_and_button_meet_aa():
    r = rules()
    bg = colour(r['body'], 'background')
    assert contrast(colour(r['body'], 'color'), bg) >= 4.5
    assert contrast(colour(r['p'], 'color'), bg) >= 4.5
    assert contrast(colour(r['label'], 'color'), colour(r['label'], 'background')) >= 4.5
    card = colour(r['.f'], 'background')
    for sel in ('.done', '.err'):
        assert contrast(colour(r[sel], 'color'), card) >= 4.5, sel
    assert re.search(r'min-height:(4[4-9]|[5-9]\d)px', r['label']), 'the Choose files button is at least 44 px tall'


def test_status_is_a_word_not_only_a_colour():
    assert "st.textContent='saved'" in PAGE and "st.textContent='FAILED (" in PAGE


NODE = shutil.which('node')


HARNESS = r"""
const parsed=[];let nid=0;
function el(tag){const e={tag,children:[],className:'',style:{},_t:'',
  set textContent(v){this._t=String(v);this.children=[]},get textContent(){return this._t+this.children.map(c=>c.textContent).join('')},
  set innerHTML(v){parsed.push(String(v))},get innerHTML(){return ''},
  appendChild(c){this.children.push(c);return c},addEventListener(t,f){this['on_'+t]=f},
  querySelector(sel){const cls=sel.slice(1);const walk=n=>{if((' '+n.className+' ').includes(' '+cls+' '))return n;for(const c of n.children){const r=walk(c);if(r)return r}return null};return walk(this)}};return e}
const els={list:el('div'),pick:el('input'),formfor:el('p')};const opened=[];
global.document={getElementById:id=>els[id],createElement:el};
global.location={search:typeof SEARCH=='string'?SEARCH:''};
global.XMLHttpRequest=function(){this.upload={};this.open=(m,u)=>{opened.push(u)};this.setRequestHeader=()=>{};this.send=()=>{}};
global.setTimeout=()=>0;
eval(SCRIPT);
const name='<img src=x onerror=alert(1)>.mp4';
els.pick.on_change({target:{files:[{name,size:2097152,type:'video/mp4'}],value:'x'}});
const row=els.list.children[0];
process.stdout.write(JSON.stringify({parsed,text:row?row.textContent:null,st:row?row.querySelector('.st').textContent:null,
  opened,formfor:els.formfor.textContent,hidden:els.formfor.hidden}));
"""


def run_page(tmp_path, search=''):
    script = PAGE[PAGE.index('<script>') + 8:PAGE.index('</script>')]
    js = tmp_path / 'run.js'
    js.write_text('const SCRIPT=' + json.dumps(script) + ';\nconst SEARCH=' + json.dumps(search) + ';\n' + HARNESS, encoding='utf-8')
    out = subprocess.run([NODE, str(js)], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


@pytest.mark.skipif(not NODE, reason='node is not installed')
def test_file_name_is_text_not_markup(tmp_path):
    got = run_page(tmp_path)
    assert got['parsed'] == [], 'markup was parsed: %r' % got['parsed']
    assert got['text'].startswith('<img src=x onerror=alert(1)>.mp4 (2.0 MB) '), got
    assert got['st'] == 'uploading', 'the queue picked the file up'
    assert got['opened'] == ['/upload-video?name=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E.mp4'] and got.get('hidden') is not False


@pytest.mark.skipif(not NODE, reason='node is not installed')
def test_a_form_check_link_sends_its_fields_with_the_upload_and_names_the_exercise_as_text(tmp_path):
    """v204: /upload?ex=…&date=…&pattern=…&held=…&slot=…&h=… makes every upload a form check of that exercise."""
    got = run_page(tmp_path, '?ex=%3Cb%3ECurl&date=2026-12-29&slot=main2&pattern=curl&held=0&h=168')
    assert got['parsed'] == [] and got.get('hidden') is False
    assert got['formfor'] == 'Form check for <b>Curl: pick one video of one set, filmed from the side.'
    assert got['opened'] == ['/upload-video?name=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E.mp4'
                             '&ex=%3Cb%3ECurl&date=2026-12-29&slot=main2&pattern=curl&held=0&h=168']
