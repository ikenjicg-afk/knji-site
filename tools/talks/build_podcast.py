#!/usr/bin/env python3
"""Builds podcast/index.html for knji.art from episodes.json (newest first).
Usage: python3 build_podcast.py episodes.json out.html"""
import html, json, re, sys
from collections import OrderedDict

eps = json.load(open(sys.argv[1], encoding='utf-8'))
out = sys.argv[2]
N = len(eps)
MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()


def clean(t):
    t = re.sub(r'\s+', ' ', t).strip()
    return t.replace(' - ', ' — ')


def dur(s):
    h, m, sec = s // 3600, s % 3600 // 60, s % 60
    return '%d:%02d:%02d' % (h, m, sec) if h else '%d:%02d' % (m, sec)


def day(d):
    y, m, dd = d.split('-')
    return '%s %s' % (dd, MON[int(m) - 1])


def two(n):
    return '%02d' % n


items = []
for i, (vid, title, date, secs) in enumerate(eps):
    items.append(dict(id=vid, t=clean(title), date=date, y=date[:4], d=dur(secs), n=N - i))

first_year = items[-1]['y']
latest = items[0]
rest = items[1:]
years = OrderedDict()
for e in rest:
    years.setdefault(e['y'], []).append(e)

E = html.escape


def card(e):
    return (
        '<li class="ep"><a class="ep-a" href="https://www.youtube.com/watch?v={id}" target="_blank" rel="noopener">'
        '<span class="fr"><img src="https://i.ytimg.com/vi/{id}/hqdefault.jpg" width="480" height="360" alt="" loading="lazy" decoding="async">'
        '<span class="tag tag-r k num">{d}</span></span>'
        '<span class="ep-data k num mute">{day} {y}</span>'
        '<span class="ep-t m">{t}</span></a></li>'
    ).format(id=e['id'], n=two(e['n']), d=e['d'], day=day(e['date']), y=e['y'], t=E(e['t']))


sections = []
for y, group in years.items():
    sections.append(
        '  <section class="yr wrap" aria-labelledby="y{y}">\n'
        '    <div class="slug grid k"><span class="a"><i class="cross" aria-hidden="true"></i><span class="num" id="y{y}">{y}</span></span>'
        '<span class="b mute">Archive</span><span class="c mute num">{c} {w}</span><span class="e mute">Newest first</span></div>\n'
        '    <ol class="eps grid">\n      {cards}\n    </ol>\n  </section>'.format(
            y=y, c=two(len(group)), w='entry' if len(group) == 1 else 'entries',
            rng=('EP %s' % two(group[0]['n'])) if len(group) == 1 else ('EP %s—%s' % (two(group[-1]['n']), two(group[0]['n']))),
            cards='\n      '.join(card(e) for e in group)))

L = latest
page = open(__file__.replace('build_podcast.py', 'podcast_template.html'), encoding='utf-8').read()
page = (page
        .replace('{{N}}', two(N))
        .replace('{{FIRST}}', first_year)
        .replace('{{L_ID}}', L['id'])
        .replace('{{L_N}}', two(L['n']))
        .replace('{{L_T}}', E(L['t']))
        .replace('{{L_D}}', L['d'])
        .replace('{{L_DAY}}', day(L['date']) + ' ' + L['y'])
        .replace('{{ARCHIVE}}', '\n'.join(sections)))
open(out, 'w', encoding='utf-8').write(page)
print('episodes', N, 'years', list(years))
