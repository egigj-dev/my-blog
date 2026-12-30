#!/usr/bin/env python3
"""Tests for build.py. Run them with:   python3 scripts/test_build.py"""
from copy import deepcopy
import json
import re
import unittest

import build

DATA = json.loads((build.ROOT / 'content/articles.json').read_text(encoding='utf-8'))
PAGE = (build.ROOT / 'index.html').read_text(encoding='utf-8')


class Check(unittest.TestCase):
    def setUp(self):
        self.data = deepcopy(DATA)
        self.first = self.data['articles'][0]

    def problems(self):
        return ' | '.join(build.check(self.data))

    def test_the_real_list_is_fine(self):
        self.assertEqual(self.problems(), '')

    def test_missing_page(self):
        self.first['page'] = 'nope.html'
        self.assertIn('articles/nope.html does not exist', self.problems())

    def test_page_left_off_the_list(self):
        self.data['articles'].pop()
        self.assertIn('is not in the list', self.problems())

    def test_listed_twice(self):
        self.data['articles'].append(deepcopy(self.first))
        self.assertIn('listed more than once', self.problems())

    def test_unknown_topic(self):
        self.first['topic'] = 'Foundation'
        self.assertIn('did you mean "Foundations"?', self.problems())

    def test_misspelled_idea(self):
        self.first['ideas'] = {'Gradiants': 'typo'}
        self.assertIn('did you mean "Gradients"?', self.problems())

    def test_misspelled_field(self):
        self.first['sumary'] = 'typo'
        self.assertIn('"sumary" is not a field I know', self.problems())

    def test_missing_icon(self):
        self.first['icon'] = 'nope'
        self.assertIn('assets/icons/nope.svg does not exist', self.problems())


class Build(unittest.TestCase):
    def test_articles_that_share_an_idea_are_connected(self):
        bloom = build.connect(DATA)
        titles = [a['title'] for a in bloom['articles']]
        a, b = titles.index('Backpropagation and Autodiff'), titles.index('Optimization Techniques')
        self.assertEqual(bloom['articles'][a]['near'][b], 'Gradients')
        self.assertEqual(bloom['articles'][b]['near'][a], 'Gradients')

    def test_related_works_both_ways(self):
        bloom = build.connect(DATA)
        for i, article in enumerate(bloom['articles']):
            for j in article['near']:
                self.assertIn(i, bloom['articles'][j]['near'])

    def test_a_new_article_appears_everywhere(self):
        data = deepcopy(DATA)
        data['articles'].append({'page': 'alexnet-paper.html', 'title': 'Brand <new>', 'topic': 'Training',
                                 'summary': 'Test & more', 'ideas': {'Gradients': 'also here'}})
        page = build.build(data, PAGE)
        self.assertEqual(len(re.findall('data-article=', page)), len(DATA['articles']) + 1)
        self.assertEqual(page.count('class="card"'), len(DATA['articles']) + 1)
        self.assertIn('Brand &lt;new&gt; and Gradients: also here.', page)
        self.assertNotIn('Brand <new>', page)
        self.assertIn('data-drawing="petal"', page)  # no icon given, so the card gets the small bloom

    def test_building_twice_changes_nothing(self):
        once = build.build(DATA, PAGE)
        self.assertEqual(build.build(DATA, once), once)


if __name__ == '__main__':
    unittest.main()
