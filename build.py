import argparse
import csv
import hashlib
import io
import json
import re
import shutil
from html import escape
from pathlib import Path
from string import Template
from urllib.request import urlopen

OUT = Path('_site')
RAW = 'https://raw.githubusercontent.com/xmp3/'


def dump(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'))


def slug(value):
    if not re.fullmatch(r'[A-Za-z0-9_-]+', value) or value in ('assets', 'data', 'search', 'library', 'playlist'):
        raise ValueError(f'Invalid route: {value!r}')
    return value


def image(path):
    return path if path.startswith('https://') else RAW + 'images/' + path


def remote_catalog():
    def rows(name, required):
        with urlopen(RAW + 'settings/main/' + name + '.csv', timeout=30) as res:
            data = res.read().decode('utf-8-sig')
        reader = csv.DictReader(io.StringIO(data), strict=True)
        missing = set(required) - set(reader.fieldnames or [])
        if missing:
            raise ValueError(f"{name}.csv missing columns: {', '.join(sorted(missing))}")
        found = False
        for row in reader:
            if None in row:
                raise ValueError(f'{name}.csv:{reader.line_num} unexpected extra columns')
            if not any((value or '').strip() for value in row.values()):
                continue
            for field in ('id', 'collection_id'):
                if field in row:
                    row[field] = (row[field] or '').strip()
            found = True
            yield reader.line_num, row
        if not found:
            raise ValueError('Empty CSV: ' + name)

    def warn(name, line, reason):
        print(f'::warning::{name}.csv:{line} - {reason}')

    def asset(key, name):
        if not name or '..' in name.split('/'):
            raise ValueError('Invalid asset in ' + key)
        return name if name.startswith('https://') else key + '/' + name

    pages, catalog = {}, {}
    for line, row in rows('collections', ('id', 'name', 'description', 'image')):
        key = slug(row['id'])
        if key in catalog:
            raise ValueError('Duplicate collection: ' + key)
        catalog[key] = [row['name'], row['description'].strip(), image(asset(key, row['image'])), []]
    for line, row in rows('tracks', ('collection_id', 'title', 'artist', 'cover', 'file')):
        key = row['collection_id']
        if key not in catalog:
            warn('tracks', line, f'Skipping track. No collections.csv entry for collection_id={key!r}')
            continue
        item = [row['title'], row['artist'], asset(key, row['cover']), asset(key, row['file']), (row.get('album') or '').strip()]
        catalog[key][3].append(item)
    for line, row in rows('pages', ('id', 'collection_id')):
        key = row['collection_id']
        if key not in catalog:
            warn('pages', line, f'Skipping link. No collections.csv entry for collection_id={key!r}')
            continue
        if not catalog[key][3]:
            warn('pages', line, f'Skipping empty collection {key!r}')
            continue
        group = pages.setdefault(slug(row['id']), [])
        if key not in group:
            group.append(key)
    for group in pages.values():
        group.sort(key=lambda key: catalog[key][0])
    return pages, catalog


def track_id(file):
    value = int.from_bytes(hashlib.sha256(file.encode()).digest()[:16], 'big')
    digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
    result = ''
    for _ in range(22):
        value, digit = divmod(value, 62)
        result = digits[digit] + result
    return result


def build(pages, catalog):
    identifiers = {}
    sections = json.loads(Path('_data/sections.json').read_text())
    labels = {item['href'].strip('/'): item['name'] for item in sections}
    for section in labels:
        if not pages.get(section):
            raise ValueError('Missing section: /' + section + '/')
    if 'tracks' in pages:
        raise ValueError('Section conflicts with the track index: tracks')
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree('assets', OUT / 'assets')
    for name in ('sw.js', 'manifest.json', 'favicon.svg'):
        shutil.copy(name, OUT)
    (OUT / '.nojekyll').touch()
    (OUT / 'data').mkdir()
    for script in Path('_includes/scripts').glob('*.js.html'):
        shutil.copy(script, OUT / 'assets/js' / script.stem)
    for file in (OUT / 'assets').rglob('*.js'):
        lines = (line.strip() for line in file.read_text().splitlines())
        file.write_text('\n'.join(line for line in lines if line and not line.startswith('//')))
    for css in (OUT / 'assets').rglob('*.css'):
        css.write_text(re.sub(r'\s*([{}:;,])\s*', r'\1', css.read_text()).strip())

    templates = {file.stem: Template(file.read_text()) for directory in
                 ('_includes/icons', '_includes/templates', '_includes/components', '_layouts')
                 for file in Path(directory).glob('*.html')}
    icons = {}
    for file in Path('_includes/icons').glob('*.html'):
        name = file.stem
        classes = 'icon-' + name
        if name in ('quaver', 'crotchet'):
            classes = 'fallback-image-icon'
        elif name in ('previous', 'next', 'repeat', 'collections'):
            classes = 'large'
        icons['icon_' + name] = templates[name].substitute(classes=classes)

    def render(template, **values):
        return templates[template].substitute(icons, **values)

    def write(route, page, title, content):
        html = render('default', page=page, module='player/index' if page == 'player' else 'local' if page in ('home','library','personal') else 'search', title=escape(title), content=content)
        target = OUT / route / 'index.html'
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_text(re.sub(r'>\s+<', '><', html.strip()))

    header = render('header')
    cards = ''.join(render('section-card', **{k: escape(v) for k, v in row.items()}) for row in sections)
    grid = '<div class="column" id="sections"><h6 class="text-base font-bold">Browse all</h6>' + cards + '</div>'
    playlist_keys = ' '.join(slug(k) for k, row in catalog.items() if row[1].strip().lower() == 'playlist')
    write('', 'home', 'Home', f'<main class="shelf"><h1>Home</h1><div id="recent" data-playlists="{playlist_keys}"></div>{grid}</main>')
    write('library', 'library', 'Your Library', '<main class="shelf"><h1>Your Library</h1><div id="saved"></div></main>')
    row = render('track', id='', title='', artist='', cover='', file='', image='', album='')
    personal = render('listen', profile=' data-profile=""', player=render('player', section='library'), name='', tracks='', successor='')
    write('playlist', 'personal', 'Playlist', personal + '<template id="local-row">' + row + '</template>' + render('picker'))
    write('search', 'search', 'Search', render('browse', header=header, section='music'))
    library = {}
    for section, keys in pages.items():
        slug(section)
        write(section, 'section', labels.get(section, section), render('browse', header=header, section=section))
        index = []
        player = render('player', section=section)
        keys = list(dict.fromkeys(keys))
        groups = {}
        for key in keys:
            groups.setdefault(catalog[key][1].strip().lower(), []).append(key)
        successors = {}
        for group in groups.values():
            successors.update(zip(group, group[1:] + group[:1]))
        for key in keys:
            slug(key)
            name, kind, art, tracks = catalog[key]
            if not tracks:
                raise ValueError('Empty collection: ' + key)
            items, links = [], {}
            for title, artist, cover, file, *extra in tracks:
                uid = track_id(file)
                if identifiers.setdefault(uid, file) != file:
                    raise ValueError('Duplicate track identifier: ' + uid)
                if uid in links:
                    continue
                links[uid] = [uid, title, artist, image(cover)]
                if uid not in library or section == 'music':
                    library[uid] = [uid, title, artist, cover, file, extra[0] if extra else '', f'/{section}/{key}/']
                items.append(render('track', id=uid, title=escape(title), artist=escape(artist),
                                    cover=escape(cover), file=escape(file), image=escape(image(cover)),
                                    album=escape(extra[0] if extra else '')))
            index.append([key, name, kind, art, list(links.values())])
            content = render('listen', profile=f' data-profile="{escape(art)}"' if kind.strip().lower() in ('artist', 'playlist') else '', player=player, name=escape(name), tracks=''.join(items),
                             successor=f'/{section}/{slug(successors[key])}/')
            write(section + '/' + key, 'player', name, content)
        (OUT / 'data' / (section + '.json')).write_text(dump(index))
    (OUT / 'data/tracks.json').write_text(dump(list(library.values())))
    print(len(list(OUT.rglob('index.html'))), 'routes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--remote', action='store_true', help='use current CSVs from xmp3/settings')
    args = parser.parse_args()
    build(*(remote_catalog() if args.remote else json.loads(Path('_data/catalog.json').read_text())))
