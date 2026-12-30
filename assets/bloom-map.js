/* Makes the bloom answer to the pointer, touch and keyboard.
   The articles come from the page (written there by scripts/build.py); the drawing is in bloom.js.
   Without this file the page still works: every article is an ordinary link. */
(function () {
    'use strict';
    const canvas = document.getElementById('bloom'), map = document.getElementById('bloom-map'), note = document.getElementById('bloom-note');
    const context = canvas.getContext('2d');
    const { articles, groups } = JSON.parse(document.getElementById('bloom-data').textContent);
    const labels = [...map.querySelectorAll('li')], chips = [...document.querySelectorAll('[data-group]')];
    const bloom = Bloom.create(Bloom.spread(articles.length));

    /* What the reader points at now, and what they chose with a tap or click: { kind: 'article' | 'group', i } */
    let hovered = null, pinned = null;

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function describe(now) {
        if (!now) return [element('p', 'Each petal is an article. Point at one, or tap it, to see which others it connects to and why.')];
        const heading = element('p');
        if (now.kind === 'group') {
            const { name, kind, members } = groups[now.i];
            heading.append(element('strong', name));
            const lines = Object.entries(members).map(([i, why]) => element('p', kind === 'topic' ? articles[i].title : articles[i].title + ': ' + why + '.', 'why'));
            return [heading, ...lines];
        }
        const article = articles[now.i], summary = element('p', article.summary + ' '), link = element('a', 'Read the article');
        link.href = article.url;
        heading.append(element('strong', article.title));
        summary.append(link);
        const ideas = groups.filter(g => g.kind === 'idea' && now.i in g.members).map(g => g.name);
        return [heading, summary, ...(ideas.length ? [element('p', 'Ideas: ' + ideas.join(', ') + '.', 'why')] : [])];
    }

    function show() {
        const now = hovered || pinned, isGroup = Boolean(now) && now.kind === 'group';
        const active = now && !isGroup ? now.i : null;
        const reasons = !now ? {} : isGroup ? groups[now.i].members : articles[active].near;
        const linked = Object.keys(reasons).map(Number);

        labels.forEach((label, i) => {
            const near = linked.includes(i);
            label.classList.toggle('is-active', i === active);
            label.classList.toggle('is-near', near);
            label.classList.toggle('is-dim', Boolean(now) && i !== active && !near);
            label.querySelector('span').textContent = reasons[i] || articles[i].topic;
        });
        chips.forEach(chip => {
            const i = Number(chip.dataset.group);
            chip.setAttribute('aria-pressed', String(Boolean(pinned) && pinned.kind === 'group' && pinned.i === i));
            chip.classList.toggle('is-near', active !== null && active in groups[i].members);
        });
        note.replaceChildren(...describe(now));
        Bloom.select(bloom, active, linked, isGroup);
        paintStill();
    }

    const same = (a, b) => a === b || Boolean(a && b && a.kind === b.kind && a.i === b.i);
    function hover(target) { if (!same(target, hovered)) { hovered = target; show(); } }
    function pin(target) { pinned = same(target, pinned) ? null : target; show(); }

    function listen(node, target) {
        node.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') hover(target); });
        node.addEventListener('pointerleave', () => hover(null));
    }
    labels.forEach((label, i) => {
        listen(label, { kind: 'article', i });
        label.addEventListener('focusin', () => hover({ kind: 'article', i }));
        label.addEventListener('focusout', () => hover(null));
    });
    chips.forEach(chip => {
        const target = { kind: 'group', i: Number(chip.dataset.group) };
        listen(chip, target);
        chip.addEventListener('click', () => pin(target));
    });

    /* Size and colors */
    let width = 0, height = 0, x = 0, y = 0, radius = 0, colors = null, anchors = null;
    function measure() {
        const box = canvas.getBoundingClientRect();
        if (!box.width) return;
        width = box.width; height = box.height; x = width / 2; y = height / 2;
        const density = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(width * density); canvas.height = Math.round(height * density);
        context.setTransform(density, 0, 0, density, 0, 0);
        const wide = window.matchMedia('(min-width: 881px)').matches;
        radius = wide ? Math.min(290, height / 2 - 34, (width - 540) / 2) : Math.min(width, height) / 2 - 18;
        anchors = wide ? labels.map(label => {
            const b = label.getBoundingClientRect();
            return { x: (label.parentElement.className === 'left' ? b.right + 12 : b.left - 12) - box.left, y: b.top + 21 - box.top };
        }) : null;
    }
    function readColors() {
        const style = getComputedStyle(document.documentElement), color = name => style.getPropertyValue(name).trim();
        colors = { st: [0, 1, 2, 3].map(i => color('--line-' + i)), dot: color('--dot'), core: color('--core'), accent: color('--accent') };
    }
    function draw() { if (width && colors) Bloom.draw(context, bloom, width, height, x, y, radius, colors, anchors); }

    /* Motion rests when the bloom is off screen, the tab is hidden, or the reader prefers less motion */
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = true, request = 0, previous = 0;
    function frame(time) {
        Bloom.step(bloom, Math.min(0.05, (time - previous) / 1000));
        previous = time;
        draw();
        request = requestAnimationFrame(frame);
    }
    function paintStill() { if (calm.matches) { Bloom.step(bloom, 0, true); draw(); } }
    function run() {
        cancelAnimationFrame(request);
        if (calm.matches) paintStill();
        else if (visible && !document.hidden) { previous = performance.now(); request = requestAnimationFrame(frame); }
    }

    /* Pointing at the petals themselves */
    function petalAt(event) {
        const box = canvas.getBoundingClientRect();
        return Bloom.hit(bloom, event.clientX - box.left, event.clientY - box.top, x, y, radius);
    }
    map.addEventListener('pointermove', event => {
        if (event.pointerType === 'touch') return;
        const box = canvas.getBoundingClientRect(), dx = event.clientX - box.left - x, dy = event.clientY - box.top - y;
        bloom.pointer = { angle: Math.atan2(dy, dx), near: Math.max(0, 1 - Math.max(0, Math.hypot(dx, dy) / radius - 1) * 2) };
        if (event.target !== canvas) return;
        const i = petalAt(event);
        canvas.style.cursor = i === null ? '' : 'pointer';
        hover(i === null ? null : { kind: 'article', i });
    });
    map.addEventListener('pointerleave', () => { bloom.pointer = null; hover(null); });
    canvas.addEventListener('click', event => {
        const i = petalAt(event);
        if (i !== null) pin({ kind: 'article', i });
        else { pinned = null; show(); }
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') { hovered = pinned = null; show(); } });

    new ResizeObserver(() => { measure(); paintStill(); }).observe(canvas);
    new IntersectionObserver(entries => { visible = entries[0].isIntersecting; run(); }).observe(canvas);
    document.addEventListener('visibilitychange', run);
    calm.addEventListener('change', run);
    window.addEventListener('themechange', () => { readColors(); paintStill(); });
    if (document.fonts) document.fonts.ready.then(() => { measure(); paintStill(); });

    measure(); readColors(); show(); run();
}());
