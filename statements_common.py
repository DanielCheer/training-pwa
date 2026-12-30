"""The statement totals feed (v210): one JSON file a separate program on this PC writes, read and checked here, served by
serve.py as GET /statements.json.

The feed holds monthly totals per category and nothing else. Its shape is a closed list: a key that is not in the shape is
an error, so a merchant, an account or a transaction can never ride along unnoticed. The file is read on every request (it
is a few kilobytes). Every failure is an error with the place in the file (a key path, never a value), never an empty feed.

private/server.json "statements": {"feed": "<absolute path of statements.json>"}. No block = the feature is off."""
import json
import os
import re

VERSION = 1
MAX_BYTES = 1024 * 1024
NAME_MAX, GOAL_MAX = 40, 60
CENTS_MAX = 10 ** 12


class ConfigError(ValueError):
    """private/server.json or its "statements" block is unusable (500 config-error)."""


class NoFeed(Exception):
    """The file is not there: the program on the PC has not written one yet (503 no-feed)."""


class BadFeed(ValueError):
    """The file is unreadable or not the shape below (500 bad-feed). str() is the key path and what is wrong with it."""


def feed_path(app_dir):
    """The configured feed file, or None when there is no "statements" block."""
    try:
        with open(os.path.join(app_dir, 'private', 'server.json'), 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        raise ConfigError('private/server.json could not be read')
    if not isinstance(cfg, dict):
        raise ConfigError('private/server.json must be an object')
    if 'statements' not in cfg:
        return None
    s = cfg['statements']
    if not (isinstance(s, dict) and set(s) == {'feed'} and isinstance(s['feed'], str) and os.path.isabs(s['feed'])):
        raise ConfigError('private/server.json "statements" must be {"feed": "<absolute path>"}')
    return s['feed']


# ---------- the shape ----------
# Each checker takes (value, path) and raises BadFeed(path: what). obj() takes exactly the keys it names.

def fail(path, what):
    raise BadFeed('%s: %s' % (path or 'the feed', what))


def whole(v, path):
    if not isinstance(v, int) or isinstance(v, bool) or abs(v) > CENTS_MAX:
        fail(path, 'must be a whole number of cents')


def count(v, path):
    if not isinstance(v, int) or isinstance(v, bool) or not 0 <= v <= 10 ** 6:
        fail(path, 'must be a count')


def boolean(v, path):
    if not isinstance(v, bool):
        fail(path, 'must be true or false')


def rate(v, path):
    if not isinstance(v, (int, float)) or isinstance(v, bool) or not -10 ** 12 <= v <= 1:
        fail(path, 'must be a share, at most 1')


def text(pattern, what):
    rx = re.compile(pattern)

    def check(v, path):
        if not isinstance(v, str) or not rx.fullmatch(v):
            fail(path, 'must be ' + what)
    return check


month = text(r'\d{4}-(0[1-9]|1[0-2])', 'a month, YYYY-MM')
code = text(r'[A-Z]{3}', 'a currency code')
stamp = text(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', 'a UTC time')
status = text('complete|partial', '"complete" or "partial"')
name = text(r'[^\x00-\x1f]{1,%d}' % NAME_MAX, 'a name of at most %d characters' % NAME_MAX)
goal = text(r'[^\x00-\x1f]{1,%d}' % GOAL_MAX, 'a name of at most %d characters' % GOAL_MAX)


def maybe(check):
    return lambda v, path: None if v is None else check(v, path)


def obj(**keys):
    keys = {k.rstrip('_'): c for k, c in keys.items()}

    def check(v, path):
        if not isinstance(v, dict):
            fail(path, 'must be an object')
        for k in keys:
            if k not in v:
                fail('%s.%s' % (path, k) if path else k, 'is missing')
        if set(v) - set(keys):
            fail(path, 'has a key that is not in the shape')   # the key is not named: it could itself be data
        for k, c in keys.items():
            c(v[k], '%s.%s' % (path, k) if path else k)
    return check


def rows(check, most):
    def run(v, path):
        if not isinstance(v, list) or len(v) > most:
            fail(path, 'must be a list of at most %d' % most)
        for i, x in enumerate(v):
            check(x, '%s[%d]' % (path, i))
    return run


FEED = obj(
    v=lambda v, path: None if v == VERSION and not isinstance(v, bool) else fail(path, 'is not the version this server reads'),
    generatedAt=stamp, currency=code, needsYou=count, categoryNames=rows(name, 100),
    months=rows(obj(month=month, status=status, accountsMissing=count, income=whole, spending=whole, net=whole, savingsRate=maybe(rate),
                    savedIn=whole, savedOut=whole, fixed=whole, variable=whole, uncategorised=obj(amount=whole, count=count, in_=whole),
                    categories=rows(obj(name=name, amount=whole, count=count, fixed=boolean), 100)), 60),
    typical=maybe(obj(months=rows(month, 12), categories=rows(obj(name=name, median=whole, suggested=whole), 100))),
    plan=maybe(obj(goal=goal, target=whole, saved=whole, needPerMonth=maybe(whole), typicalSurplus=maybe(whole), gap=maybe(whole), reachedMonth=maybe(month))),
    otherCurrencies=rows(obj(currency=code, in_=whole, out=whole), 20))


def check_feed(feed):
    """The shape, then what a shape cannot say: every category is on the list, months run forward, each month adds up."""
    FEED(feed, '')
    known = set(feed['categoryNames'])
    named = [('months[%d].categories[%d].name' % (i, j), c['name']) for i, m in enumerate(feed['months']) for j, c in enumerate(m['categories'])]
    named += [('typical.categories[%d].name' % j, c['name']) for j, c in enumerate((feed['typical'] or {'categories': []})['categories'])]
    for path, n in named:
        if n not in known:
            fail(path, 'is not in categoryNames')
    for i, m in enumerate(feed['months']):
        if i and feed['months'][i - 1]['month'] >= m['month']:
            fail('months[%d].month' % i, 'must be later than the month before it')
        if sum(c['amount'] for c in m['categories']) + m['uncategorised']['amount'] != m['spending']:
            fail('months[%d].spending' % i, 'is not the sum of its categories')
        if m['income'] - m['spending'] != m['net']:
            fail('months[%d].net' % i, 'is not income minus spending')
    return feed


def load_feed(path):
    """The checked feed. Raises NoFeed or BadFeed."""
    try:
        with open(path, 'rb') as f:
            raw = f.read(MAX_BYTES + 1)
    except FileNotFoundError:
        raise NoFeed() from None
    except OSError:
        raise BadFeed('the feed: could not be read') from None
    if len(raw) > MAX_BYTES:
        raise BadFeed('the feed: is far too big')
    try:
        feed = json.loads(raw.decode('utf-8'))
    except ValueError:                      # its text would quote the file
        raise BadFeed('the feed: is not valid JSON') from None
    return check_feed(feed)
