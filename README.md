# AI/ML Learning Blog

Articles on deep learning fundamentals, with interactive visualizations you can run in the browser. Published as a static site on GitHub Pages at `https://egigj-dev.github.io/my-blog/`.

## Articles

The homepage lists every article: <https://egigj-dev.github.io/my-blog/#articles>. The list itself is [`content/articles.json`](content/articles.json).

## How results are labelled

Articles distinguish paper results, the author's reported project results, values computed from synthetic data, and schematic charts. The CIFAR-10 training chart is schematic, and the project figures in that article are author-reported, with no published logs. Keep these labels accurate when editing.

## Project structure

```
content/articles.json   The list of articles. Change this and the homepage follows
index.html              Homepage. Its article parts are written by scripts/build.py
articles/               HTML articles sharing theme and accessibility assets
assets/bloom.js         Draws the bloom, one petal per article
assets/bloom-map.js     Makes the bloom answer to pointer, touch and keyboard
assets/drawings.js      Moves the drawing on each article card, one function per drawing
assets/home.css         Homepage colors and layout
assets/icons/           The still version of each card drawing, shown without JavaScript
assets/viz-core.js      Shared helpers for the article visualizations
assets/site.js          Shared theme (theme key, legacy migration, storage fallback)
assets/article.css      The design of every article: colors, layout, boxes and figures
assets/site.css         Shared by all pages: skip link and reduced motion
assets/*.js             One visualization module per article
scripts/build.py        Checks the list and writes the homepage from it
scripts/test_build.py   Tests for build.py
scripts/check_site.py   Static link and JavaScript syntax checks
```

## Browser dependencies

Some scripts and fonts load from CDNs:

- Homepage: Google Fonts only. The bloom and the card drawings have no library dependency.
- Articles: D3, GSAP, Chart.js and Three.js, depending on the article.

If a CDN is unavailable, the homepage and its article links still work. Interactive figures in articles may not render.

## Local preview

```bash
python3 scripts/build.py
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Adding an article

1. Add the page as `articles/your-article.html`, using an existing article as a template. It must say "N min read" somewhere.
2. Add an entry to `content/articles.json`:

```json
{
  "page": "your-article.html",
  "title": "Your Article",
  "topic": "Training",
  "summary": "One or two sentences for the card.",
  "ideas": {
    "Gradients": "Why this article is about gradients"
  },
  "related": {
    "alexnet-paper.html": "Why these two belong together"
  }
}
```

The bloom gets a petal, and the card, the lists and the connections follow. The order of the list is the order on the page.

- `topic` must be one of the names in `topics` at the top of the file. Add a new one there first.
- `ideas` is optional. Articles that use the same idea are connected. Spell it the same way each time.
- `related` is optional. Write it on one of the two articles, and it works in both directions.
- `icon` is optional: the name of a drawing in `assets/icons`, without `.svg`. Without it, the card shows a small bloom. The moving version has the same name in `assets/drawings.js`; a drawing that is only in `assets/icons` stays still.

To remove an article, delete its entry and its page.

## Checks

```bash
python3 scripts/test_build.py
python3 scripts/check_site.py
python3 scripts/validate.py
node scripts/test-numerics.js
```

Python standard-library checks and Node VM regressions require no installed packages. CI runs both Python checks; the validator also runs the numerical suite. These checks do not establish browser rendering or reproduce training results.

## Deployment

Every push to `main` runs `.github/workflows/publish.yml`. It builds the homepage, runs the checks, and publishes the result to GitHub Pages. If the list has a mistake or a check fails, nothing is published and the current site stays up. The Actions tab shows the reason. Pull requests run the same checks without publishing.

This needs **Settings > Pages > Source** set to **GitHub Actions**.

## Known limitations

- The bloom is drawn for up to about 16 articles. Beyond that it gets crowded.
- After an edit on GitHub, the published homepage is up to date but `index.html` in the repository is not, until someone runs `scripts/build.py` and commits it.
- Article pages have not been fully reviewed for keyboard and screen-reader use.

## Author

**Egi Gjineci**, AI/ML Engineer, Tirana, Albania.

## License

MIT. See [LICENSE.txt](LICENSE.txt).
