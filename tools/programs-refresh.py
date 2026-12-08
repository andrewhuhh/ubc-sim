"""Refresh the Vancouver listings. pip install beautifulsoup4; see docs/PROGRAMS.md."""
import argparse
import html
import json
import re
import subprocess
import unicodedata
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup

ap = argparse.ArgumentParser()
ap.add_argument('--cache', type=Path, required=True, help='Empty for a fresh fetch; reuse only within one snapshot.')
ap.add_argument('--date', required=True, help='Retrieval date in Vancouver, YYYY-MM-DD')
args = ap.parse_args()
args.cache.mkdir(parents=True, exist_ok=True)
CAL = 'https://vancouver.calendar.ubc.ca'
FINDER = 'https://you.ubc.ca/programs/'
GRAD = 'https://www.grad.ubc.ca/prospective-students/graduate-degree-programs'


def node(n):
    return f'{CAL}/node/{n}'


def page(key, url):
    f = args.cache / str(key)
    if not f.exists():
        body = subprocess.check_output(['curl', '-fsSL', '--retry', '2', url])
        f.write_bytes(body)
    return BeautifulSoup(f.read_bytes(), 'html.parser', from_encoding='utf-8')


def text(el):
    return ' '.join(el.stripped_strings).strip()


def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


faculties = [
    ('applied-science', 'Faculty of Applied Science', 'Applied Science', 'red', 14463),
    ('arts', 'Faculty of Arts', 'Arts', 'navy', 14558),
    ('commerce', 'Faculty of Commerce and Business Administration', 'Sauder', 'green', 14749),
    ('dentistry', 'Faculty of Dentistry', 'Dentistry', 'neutral', 14802),
    ('education', 'Faculty of Education', 'Education', 'navy', 14823),
    ('forestry', 'Faculty of Forestry & Environmental Stewardship', 'Forestry', 'green', 14872),
    ('graduate-studies', 'Graduate and Postdoctoral Studies', 'Graduate Studies', 'neutral', 14947),
    ('land-food', 'Faculty of Land and Food Systems', 'Land & Food Systems', 'green', 14406),
    ('law', 'Peter A. Allard School of Law', 'Allard Law', 'navy', 15179),
    ('medicine', 'Faculty of Medicine', 'Medicine', 'red', 15216),
    ('pharmaceutical-sciences', 'Faculty of Pharmaceutical Sciences', 'Pharmaceutical Sciences', 'gold', 15328),
    ('science', 'Faculty of Science', 'Science', 'navy', 15371),
    ('vantage', 'UBC Vantage College', 'Vantage', 'neutral', 15488),
]
parents = {name.lower(): ([id], n) for id, name, _, _, n in faculties}
parents.update({
    'faculty of applied science (engineering)': (['applied-science'], 14463),
    'school of nursing': (['applied-science'], 15316),
    'school of kinesiology': (['education'], 15154),
    'school of architecture and landscape architecture': (['applied-science'], 14529),
    'school of social work': (['arts'], 15455),
    'school of music': (['arts'], 15291),
    'vancouver school of economics': (['arts'], 15477),
    'ubc sauder school of business': (['commerce'], 14749),
    'ubc sauder school of business / department of computer science': (['commerce', 'science'], 14749),
})
degrees = {}
programs = {}


def degree(short, name):
    id = slug(short)
    degrees.setdefault(id, dict(id=id, short=short, name=name))
    return id


def add(name, deg, fac, source, *, aliases=(), mapping=(), id=None, kind='listing'):
    id = id or slug(f'{name}-{deg}')
    row = programs.setdefault(id, dict(id=id, name=name, degreeId=deg, facultyIds=sorted(set(fac)),
                                       aliases=[], sources=[], parentSources=[], kind=kind))
    assert row['degreeId'] == deg and row['facultyIds'] == sorted(set(fac)), (row, name, deg, fac)
    for key, values in [('sources', [source]), ('parentSources', mapping), ('aliases', aliases)]:
        for value in values:
            if value and value not in row[key] and (key != 'aliases' or value != row['name']):
                row[key].append(value)
    return id


under = page('under', FINDER)
data = json.JSONDecoder().raw_decode(under.select_one('#programs-list-js-extra').string.split(' = ', 1)[1])[0]
labels = {i['value']: text(i.find_next('label')) for i in under.select('input[data-taxonomy=degrees]')}
codes = dict(zip(
    'applied-science arts commerce computer-science dental-science design-in-architecture-landscape-architecture-urbanism education fine-arts indigenous-land-stewardship international-economics kinesiology media-studies medical-laboratory-science midwifery music pharmaceutical-sciences science science-in-applied-biology science-in-food-and-resource-economics science-in-food-nutrition-and-health science-in-global-resource-systems science-in-natural-resources science-in-nursing science-in-wood-products-processing social-work urban-forestry'.split(),
    'BASc BA BCom BCS BDSc BDes BEd BFA BILS BIE BKin BMS BMLSc BMw BMus BPSc BSc BSc-APBI BSc-FRE BSc-FNH BSc-GRS BSc-NRES BSN BSc-WPP BSW BUF'.split(), strict=True))
codes = {'bachelor-of-' + k: v for k, v in codes.items()}
codes.update({'doctor-of-dental-medicine': 'DMD', 'doctor-of-medicine': 'MD', 'doctor-of-pharmacy': 'PharmD',
              'juris-doctor': 'JD', 'master-of-architecture': 'MArch', 'master-of-journalism': 'MJ', 'master-of-management': 'MM'})
finder_links = []
for row in data['programs']:
    if 'vancouver' not in {c['slug'] for c in row['campuses']}:
        continue
    title = html.unescape(row['title'])
    name = re.sub(r' \((BA|BSc|BFA)\)$', '', title)
    fs, evidence = [], []
    for term in map(html.unescape, row['termNames']):
        if term in parents:
            ids, ref = parents[term]
            fs.extend(ids)
            evidence.append(node(ref))
        elif re.search(r'faculty of |school of | college$', term):
            raise ValueError(f'Unmapped parent: {term}')
    assert fs, title
    aliases = {'Commerce': ['Sauder', 'UBC Sauder School of Business', 'Business'],
               'Business and Computer Science': ['BUCS', 'Sauder'],
               'Computer Science': ['CS', 'CPSC'], 'Integrated Computer Science': ['BCS second degree'],
               'Nursing': ['MacIsaac School of Nursing']}.get(name, [])
    ids = []
    if name == 'Bachelor + Master of Management Dual Degree':
        options = [degree('Bachelor + MM', name)]
        fs, evidence = [], [row['link']]
    else:
        options = [degree(codes[k], labels[k]) for k in row['degrees']] or [None]
    for deg in options:
        fac = {'ba': ['arts'], 'bsc': ['science']}[deg] if name == 'Combined Majors in Statistics' else fs
        ids.append(add(name, deg, fac, row['link'], mapping=evidence, aliases=aliases,
                       id=slug(name) if deg is None else None))
    finder_links.append(dict(title=title, url=row['link'], programIds=ids))

grad_links = []
grad_pages = []
url = GRAD
while url:
    assert url not in grad_pages and len(grad_pages) < 50
    idx = len(grad_pages)
    listing = page('grad' + (str(idx) if idx else ''), url)
    grad_pages.append(url)
    rows = listing.select('tbody tr')
    assert rows, url
    for tr in rows:
        subject, title, faculty = [text(c) for c in tr.select('td')]
        full, short = re.fullmatch(r'(.+) \(([^()]*)\)', title).groups()
        link = urljoin(GRAD, tr.select_one('a')['href'])
        fs, ref = parents[faculty.lower()]
        aliases = [subject]
        base = {'PhD': 'Doctor of Philosophy', 'MA': 'Master of Arts', 'MSc': 'Master of Science',
                'MFA': 'Master of Fine Arts', 'MEd': 'Master of Education', 'MASc': 'Master of Applied Science',
                'MEng': 'Master of Engineering', 'MEL': 'Master of Engineering Leadership',
                'MHLP': 'Master of Health Leadership and Policy', 'DMA': 'Doctor of Musical Arts',
                'MMUS': 'Master of Music', 'MSCB': 'Master of Science in Business Administration'}.get(short, full)
        degree_name = {'MARCH': 'MArch', 'MMUS': 'MMus', 'MSCB': 'MScB'}.get(short, short)
        deg = degree(degree_name, base)
        name = full.removeprefix(base + ' in ') if full.startswith(base + ' in ') else subject
        if name.startswith('Business Administration in '):
            name = name.removeprefix('Business Administration in ')
        if deg == 'dmd':
            name = 'Dentistry'
        if deg == 'pharmd':
            name = 'Pharmacy'
        if deg in {'mba', 'mm', 'mban', 'pmba', 'mph-msn', 'mdphd', 'mptphd', 'mgem', 'msfm', 'maslis'}:
            name = full
        if subject == 'Audiology and Speech Sciences' and short == 'MSc':
            name = full.removeprefix('Master of Science in ')
        if deg == 'md':
            name = 'Medicine'
        evidence = [url, node(ref)]
        if subject == 'Biomedical Engineering':
            fs = ['applied-science', 'medicine']
            evidence += [node(15498)]
        if deg == 'mph-msn':
            fs = ['medicine', 'applied-science']
            evidence += [node(15316)]
        id = add(name, deg, fs, link, aliases=aliases, mapping=evidence)
        grad_links.append(dict(title=title, url=link, programId=id))
    nxt = listing.select_one('.pager__item--next a[href]')
    url = urljoin(url, nxt['href']) if nxt else None

directory = page('cal', CAL + '/faculties-colleges-and-schools')
subjects = []
synonyms = {
    'French Language, Literatures and Cultures': 'French', 'German Studies': 'German',
    'Environment and Sustainability': 'Geography: Environment and Sustainability', 'Human Geography': 'Geography: Human Geography',
    'the Study of Religion': 'Religion', 'Political Science and Philosophy': 'Philosophy and Political Science',
    'Economics and Mathematics': 'Mathematics and Economics', 'Geological Sciences': 'Geology',
    'Theatre': 'Theatre Studies', 'Science': 'Combined Major in Science',
}
for folder, start, end, deg, faculty, ref in [
        ('bachelor-arts', 'African Studies', 'Minor in Writing and Communication', 'ba', 'arts', 14558),
        ('bachelor-science', 'Astronomy', 'Zoology', 'bsc', 'science', 15371)]:
    menu = list(dict.fromkeys((text(a), a['href']) for a in directory.select(f'nav a[href*="/{folder}/"]')))
    titles = [name for name, _ in menu]
    for title, href in menu[titles.index(start):titles.index(end) + 1]:
        url = urljoin(CAL, href)
        article = page(href.replace('/', '_'), url).select_one('main article')
        matches = []
        for heading in article.select('h2,h3,h4'):
            label = text(heading)
            match = re.fullmatch(r'(?:Combined )?(?:Major|Honours)(?: Program)?(?: in | \(\d+\):\s*)(.+)', label)
            if not match:
                continue
            subject = re.sub(r'\s*\([A-Z][A-Z0-9_., /&-]*\)(?:\s*\d+)?\s*$', '', match[1]).strip()
            if re.search(r'Another Subject|Area of Focus| Emphasis$| and (?:another|a) |^Other |see below', subject, re.I):
                continue
            name = synonyms.get(subject, subject)
            key = slug(f'{name}-{deg}')
            parts = name.split(' and ')
            reverse = slug(f'{parts[-1]} and {parts[0]}-{deg}') if len(parts) == 2 else ''
            if key not in programs and reverse in programs:
                key = reverse
            existing = programs.get(key)
            fac = existing['facultyIds'] if existing else [faculty]
            matches.append(add(name, deg, fac, url, id=key, aliases=[subject], mapping=[node(ref)]))
            if subject == 'Behavioural Neuroscience' and 'suspended until further notice' in text(article):
                programs[key]['kind'] = 'suspended-intake'
        subjects.append(dict(title=title, source=url, programIds=sorted(set(matches))))
index = page('degrees', node(15513))
calendar = []
for a in index.select('main article a[href]'):
    unit, url = text(a), a['href']
    detail = page(url.rsplit('/', 1)[1], url)
    if unit == 'Introduction':
        continue
    if unit == 'Graduate Studies':
        url = detail.select_one('article a[href]')['href']
        detail = page(url.rsplit('/', 1)[1], url)
    for tr in detail.select('article tr'):
        cells = [text(c) for c in tr.select('td')]
        if len(cells) == 2:
            calendar.append(dict(section=unit, name=cells[0], short=cells[1], source=url))

for a in directory.select('nav a[href*="/bachelor-commerce/"]'):
    name = text(a)
    if name in {'Accounting', 'Business Technology Management', 'Entrepreneurship', 'Finance', 'General Business Management',
                'Global Supply Chain and Logistics Management', 'Marketing', 'Operations and Logistics',
                'Organizational Behaviour and Human Resources', 'Real Estate'}:
        add(name, 'bcom', ['commerce'], urljoin(CAL, a['href']), aliases=['Sauder', 'Commerce'], mapping=[node(14749)])

add('Business in Real Estate', degree('BBRE', 'Bachelor of Business in Real Estate'), ['commerce'], node(14771), mapping=[node(14749)])
add('Kinesiology', 'bkin', ['education'], node(15155), mapping=[node(15154)])
add('Architecture and Landscape Architecture', degree('MArch/MLA', 'Master of Architecture and Master of Landscape Architecture'),
    ['applied-science'], node(14529), mapping=[node(14529)])
add('Business Administration and Law', degree('MBA/JD', 'Master of Business Administration with Juris Doctor'),
    ['commerce', 'law'], node(15515), mapping=[node(15515), node(15522)], aliases=['JD/MBA', 'Sauder', 'Allard'])
add('Flexible Doctor of Pharmacy', 'pharmd', ['pharmaceutical-sciences'], node(15363), mapping=[node(15528)])
add('Rehabilitation Science', degree('MRSc', 'Master of Rehabilitation Science'), ['medicine'], node(15093),
    mapping=[node(15524)], kind='calendar')
curriculum = { ' '.join(text(a).split()): urljoin(CAL, a['href']) for a in directory.select('nav a[href]') }
emba = 'Executive Master of Business Administration'
add(emba, degree('EMBA', emba), ['commerce'], curriculum[emba], mapping=[node(15515)], aliases=['Sauder'], kind='calendar')
ap_url = curriculum['Asia Pacific Policy Studies']
for short, suffix, other, ref in [
        ('MAAPPS', '', None, 15536), ('MAAPPS/JD', ' with Juris Doctor', 'law', 15522),
        ('MAAPPS/MAP', ' with Master of Arts in Planning', 'applied-science', 14794),
        ('MAAPPS/MBA', ' with Master of Business Administration', 'commerce', 15515)]:
    name = 'Asia Pacific Policy Studies' + suffix
    add(name, degree(short, 'Master of Arts in ' + name), ['arts', other] if other else ['arts'],
        ap_url, mapping=[node(15536), node(ref)], kind='suspended-intake')
add('Human Kinetics', degree('BHK', 'Bachelor of Human Kinetics'), ['education'], node(15154),
    mapping=[node(15154)], kind='legacy')
legacy = page('99428', node(99428))
legacy_rows = {
    'B.Sc. in Forest Bioeconomy Sciences and Technology': ('Forest Bioeconomy Sciences and Technology', 'BSc-FBST'),
    'B.Sc. in Forest Sciences': ('Forest Sciences', 'BSc-For'),
    'B.S.F. (Bachelor of Science in Forestry)': ('Forestry', 'BSF'),
    'B.Sc. in Natural Resources Conservation': ('Natural Resources Conservation', 'BSc-NRC'),
    'B.Sc. in Wood Products Processing': ('Wood Products Processing', 'BSc-WPP'),
}
for a in legacy.select('article a[href]'):
    name, short = legacy_rows[text(a)]
    add(name, degree(short, 'Bachelor of Science in ' + name), ['forestry'], a['href'],
        mapping=[node(14872), node(99428)], kind='legacy')

def normalized(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())


degree_terms = {normalized(d[key]): d['id'] for d in degrees.values() for key in ['name', 'short']}
calendar_alias = {
    'M.A. (Child. Lit.)': 'ma', 'M.Sc. (Bus. Admin.)': 'mscb', 'M.A.S./M.L.I.S.': 'maslis',
    'J.D./M.B.A.': 'mba-jd', 'LL.M. (T.)': 'llmt', 'LL.M. in Taxation': 'llmt',
    'M.P.T./Ph.D.': 'mptphd', 'M.A.S.L.A.': 'masla', 'M.Sc./Dip.Endo.': 'msc-dip-endodontics',
    'M.Sc./Dip.Ortho.': 'msc-dip-orthodontics', 'M.Sc./Dip.Ped.Dent.': 'msc-dip-pediatric-dentistry',
    'M.Sc./Dip.Perio.': 'msc-dip-periodontics', 'M.Sc./Dip.Prostho.': 'msc-dip-prosthodontics',
    'Ph.D./Dip.Endo': 'phd-dip-endodontics', 'Ph.D./Dip.Ortho.': 'phd-dip-orthodontics',
    'Ph.D./Dip.Ped.Dent.': 'phd-dip-pediatric-dentistry', 'Ph.D./Dip.Perio.': 'phd-dip-periodontics',
    'Ph.D./Dip.Prostho.': 'phd-dip-prosthodontics',
}
for row in calendar:
    row['degreeId'] = (degree_terms.get(normalized(row['name'])) or degree_terms.get(normalized(row['short']))
                       or calendar_alias.get(row['short']))
    if row['degreeId'] is None:
        row['disposition'] = 'Calendar award only; not independently confirmed in the Vancouver program listings.'
        if row['name'] == 'International Master of Business Administration':
            row['disposition'] = 'International delivery, potentially entirely outside Canada; no separate Vancouver listing found.'
            row['detailSource'] = curriculum[row['name']]
for id, name, short, color, ref in faculties:
    if id in {'applied-science', 'arts', 'commerce', 'education', 'forestry', 'land-food', 'science'}:
        add(short + ' — general / undeclared', None, [id], node(ref), aliases=['General', 'Undeclared'],
            mapping=[node(ref)], id='general-' + id, kind='general')
add('Not listed', None, [], None, id='not-listed', kind='fallback')

artifact = dict(snapshot=args.date, scope='UBC Vancouver listings; not an admissions guide',
                sources=dict(finder=FINDER, graduate=grad_pages, calendar=node(15513)),
                faculties=[dict(id=i, name=n, short=s, color=c, source=node(ref)) for i, n, s, c, ref in faculties],
                degrees=sorted(degrees.values(), key=lambda d: d['id']),
                programs=sorted(programs.values(), key=lambda p: p['id']),
                coverage=dict(finder=finder_links, graduate=grad_links, calendar=calendar, subjectPages=subjects))
path = Path('tools/data/vancouver-programs.json')
path.parent.mkdir(exist_ok=True)
if path.exists():
    prior = json.loads(path.read_text())
    retired = {p['id'] for p in prior['programs']} - set(programs)
    if retired:
        raise ValueError(f'Persisted IDs cannot disappear: preserve or explicitly migrate {sorted(retired)}')
path.write_text(json.dumps(artifact, ensure_ascii=False, indent=1) + '\n')
