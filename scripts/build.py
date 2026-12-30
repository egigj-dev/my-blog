#!/usr/bin/env python3
"""Build the home page from content/articles.json.

Run it from anywhere:   python3 scripts/build.py

It works in three steps, one function each:
  1. check(data)    find mistakes in the list, and stop if there are any
  2. connect(data)  work out which articles share an idea
  3. fill(page, …)  write the results between the "build" comments in index.html

Only the Python standard library is used, so there is nothing to install.
"""
from difflib import get_close_matches
from html import escape
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = ('page', 'title', 'topic', 'summary')
OPTIONAL = ('icon', 'ideas', 'related')
DEFAULT_ICON = 'petal'
COMFORTABLE = 16  # beyond this many petals the bloom gets crowded


# ---------- 1. check ----------

def check(data, root=ROOT):
    """Return a list of problems, in plain words. An empty list means all is well."""
    problems = []
    topics, articles = data.get('topics', []), data.get('articles', [])
    pages = [a.get('page') for a in articles]
    ideas = [idea for a in articles for idea in a.get('ideas', {})]

    if not articles:
        problems.append('The list has no articles')

    for number, article in enumerate(articles, 1):
        name = article.get('title') or f'Article number {number}'

        for field in REQUIRED:
            if not article.get(field):
                problems.append(f'{name}: "{field}" is missing')
        for field in article:
            if field not in REQUIRED + OPTIONAL:
                problems.append(f'{name}: "{field}" is not a field I know')

        page = article.get('page')
        if page and pages.count(page) > 1:
            problems.append(f'{name}: {page} is listed more than once')
        if page and not (root / 'articles' / page).is_file():
            problems.append(f'{name}: articles/{page} does not exist')
        elif page and reading_time(page, root) is None:
            problems.append(f'{name}: articles/{page} does not say "N min read"')

        topic = article.get('topic')
        if topic and topic not in topics:
            problems.append(f'{name}: the topic "{topic}" is not in "topics"{suggest(topic, topics)}')

        icon = article.get('icon', DEFAULT_ICON)
        if not (root / 'assets/icons' / f'{icon}.svg').is_file():
            problems.append(f'{name}: assets/icons/{icon}.svg does not exist')

        for other in article.get('related', {}):
            if other not in pages:
                problems.append(f'{name}: related article {other} is not in the list{suggest(other, pages)}')

        # An idea used once is fine, unless it looks like a misspelling of another one.
        for idea in article.get('ideas', {}):
            others = [i for i in ideas if i != idea]
            if ideas.count(idea) == 1 and suggest(idea, others):
                problems.append(f'{name}: the idea "{idea}" is used only here{suggest(idea, others)}')

    # Every page in the folder should be on the list, or nobody will find it.
    for path in sorted((root / 'articles').glob('*.html')):
        if path.name not in pages:
            problems.append(f'articles/{path.name} is not in the list')
    return list(dict.fromkeys(problems))


def suggest(word, known):
    """Return ', did you mean …?' when a known word looks almost the same."""
    match = get_close_matches(word, [k for k in known if k], n=1, cutoff=0.85)
    return f', did you mean "{match[0]}"?' if match else ''


def reading_time(page, root=ROOT):
    """Read the "11 min read" that each article shows, so it is written in one place only."""
    found = re.search(r'(\d+) min read', (root / 'articles' / page).read_text(encoding='utf-8'))
    return int(found[1]) if found else None


# ---------- 2. connect ----------

def connect(data):
    """Turn the list into what the bloom needs.

    articles[i]['near'] maps the position of a related article to the reason.
    groups are the topics first, then the ideas. Each maps positions to a reason.
    """
    listed = data['articles']
    position = {a['page']: i for i, a in enumerate(listed)}
    near = [{} for _ in listed]

    ideas = {}
    for i, article in enumerate(listed):
        for idea, why in article.get('ideas', {}).items():
            ideas.setdefault(idea, {})[i] = why

    # Two articles with the same idea are connected through it.
    for idea, members in ideas.items():
        for i in members:
            for j in members:
                if i != j:
                    near[i].setdefault(j, idea)

    # A "related" entry is written once and works in both directions.
    for i, article in enumerate(listed):
        for page, why in article.get('related', {}).items():
            near[i][position[page]] = near[position[page]][i] = why

    topics = [{'name': t, 'kind': 'topic', 'members': {i: '' for i, a in enumerate(listed) if a['topic'] == t}}
              for t in data['topics']]
    # The ideas that connect the most articles come first.
    shared = sorted(ideas.items(), key=lambda item: -len(item[1]))
    groups = topics + [{'name': n, 'kind': 'idea', 'members': m} for n, m in shared]
    return {
        'articles': [{'title': a['title'], 'topic': a['topic'], 'url': 'articles/' + a['page'],
                      'summary': a['summary'], 'near': near[i]} for i, a in enumerate(listed)],
        'groups': [g for g in groups if g['members']],
    }


# ---------- 3. fill ----------

def petal_labels(bloom):
    """The article names on both sides of the bloom: first half left, second half right."""
    half = len(bloom['articles']) // 2
    sides = {'left': range(half), 'right': range(half, len(bloom['articles']))}
    html = []
    for side, numbers in sides.items():
        html.append(f'<ul class="{side}" style="--rows:{len(numbers)}">')
        for i in numbers:
            a = bloom['articles'][i]
            html.append(f'  <li data-article="{i}"><a href="{escape(a["url"])}">{escape(a["title"])}'
                        f'<span>{escape(a["topic"])}</span></a></li>')
        html.append('</ul>')
    return html


def buttons(bloom, kind):
    return [f'<button type="button" data-group="{i}" aria-pressed="false">{escape(g["name"])}</button>'
            for i, g in enumerate(bloom['groups']) if g['kind'] == kind]


def reasons(data):
    """Every connection in words, for readers who prefer a list."""
    titles = {a['page']: a['title'] for a in data['articles']}
    html = []
    for a in data['articles']:
        links = list(a.get('ideas', {}).items()) + [(titles[p], w) for p, w in a.get('related', {}).items()]
        for name, why in links:
            html.append(f'<li>{escape(a["title"])} and {escape(name)}: {escape(why)}.</li>')
    return html


def cards(data, root=ROOT):
    html = []
    for a in data['articles']:
        name = a.get('icon', DEFAULT_ICON)
        icon = (root / 'assets/icons' / f'{name}.svg').read_text(encoding='utf-8').strip()
        html += [
            f'<a href="articles/{escape(a["page"])}" class="card">',
            # assets/drawings.js puts the moving version of the drawing in this span
            f'  <span class="drawing" data-drawing="{escape(name)}">{icon}</span>',
            '  <div>',
            f'    <h3>{escape(a["title"])}</h3>',
            f'    <p>{escape(a["summary"])}</p>',
            f'    <small>{escape(a["topic"])}, {reading_time(a["page"], root)} min read</small>',
            '  </div>',
            '</a>',
        ]
    return html


def fill(page, name, lines):
    """Replace everything between <!-- build:name --> and <!-- /build:name -->."""
    pattern = re.compile(rf'^( *)<!-- build:{name} -->.*?<!-- /build:{name} -->', re.S | re.M)
    match = pattern.search(page)
    if not match:
        raise SystemExit(f'index.html has no "build:{name}" comments')
    indent = match[1]
    body = '\n'.join([f'<!-- build:{name} -->', *lines, f'<!-- /build:{name} -->'])
    body = '\n'.join(indent + line for line in body.split('\n'))
    return page[:match.start()] + body + page[match.end():]


def build(data, page, root=ROOT):
    bloom = connect(data)
    # "<" is written as \u003c so that no text can end the script tag early.
    as_json = json.dumps(bloom, ensure_ascii=False).replace('<', '\\u003c')
    page = fill(page, 'petals', petal_labels(bloom))
    page = fill(page, 'topics', buttons(bloom, 'topic'))
    page = fill(page, 'ideas', buttons(bloom, 'idea'))
    page = fill(page, 'reasons', reasons(data))
    page = fill(page, 'cards', cards(data, root))
    return fill(page, 'data', [f'<script type="application/json" id="bloom-data">{as_json}</script>'])


def main():
    try:
        data = json.loads((ROOT / 'content/articles.json').read_text(encoding='utf-8'))
    except json.JSONDecodeError as error:
        sys.exit(f'content/articles.json, line {error.lineno}: {error.msg}. '
                 'Often this is a missing comma, or one too many at the end of a list.')
    problems = check(data)
    if problems:
        sys.exit('content/articles.json needs a fix:\n' + '\n'.join(f'  - {p}' for p in problems))
    index = ROOT / 'index.html'
    index.write_text(build(data, index.read_text(encoding='utf-8')), encoding='utf-8')
    count = len(data['articles'])
    print(f'Built index.html with {count} articles')
    if count > COMFORTABLE:
        print(f'Note: the bloom is drawn for up to about {COMFORTABLE} petals, and it now has {count}')


if __name__ == '__main__':
    main()
