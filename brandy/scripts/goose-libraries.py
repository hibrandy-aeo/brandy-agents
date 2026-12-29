"""Writes brandy/legal/GOOSE-LIBRARIES.txt: the Rust libraries inside the `goose` program and their licences.
Usage, once for each new engine version: python3 goose-libraries.py <folder with the Goose source>"""
import collections, concurrent.futures, io, pathlib, re, subprocess, sys, tarfile, urllib.request

source = pathlib.Path(sys.argv[1])
out = pathlib.Path(__file__).resolve().parent.parent / 'legal' / 'GOOSE-LIBRARIES.txt'
TARGETS = ['x86_64-pc-windows-msvc', 'x86_64-unknown-linux-gnu', 'aarch64-apple-darwin', 'x86_64-apple-darwin']

command = ['cargo', 'tree', '-p', 'goose-cli', '-e', 'normal', '--prefix', 'none', '-f', '{p}']
for target in TARGETS:
    command += ['--target', target]
tree = subprocess.run(command, cwd=source, check=True, capture_output=True, text=True).stdout
# Goose's own crates have a folder behind their name. They are under Goose's licence.
crates = sorted({(m[1], m[2]) for line in tree.splitlines() if '(/' not in line and (m := re.match(r'(\S+) v(\S+)', line))})


def fetch(crate):
    name, version = crate
    url = f'https://static.crates.io/crates/{name}/{name}-{version}.crate'
    data = urllib.request.urlopen(url, timeout=60).read()
    about, texts = '', []
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        for member in archive:
            parts = member.name.split('/')
            if not member.isfile() or len(parts) > 3:
                continue
            if parts[1:] == ['Cargo.toml']:
                about = archive.extractfile(member).read().decode('utf8', 'replace')
            elif re.match(r'(licen[cs]e|copying|notice|copyright)', parts[-1], re.I) and not parts[-1].endswith(('.rs', '.py', '.toml')):
                texts.append((parts[-1], archive.extractfile(member).read().decode('utf8', 'replace').replace('\r', '').strip()))
    field = lambda key: (re.search(rf'^{key} = "(.*)"', about, re.M) or ['', ''])[1]
    authors = re.search(r'^authors = \[(.*?)\]', about, re.M | re.S)
    by = ', '.join(re.findall(r'"(.*?)(?: <.*?>)?"', authors[1])) if authors else ''
    return name, version, field('license') or 'see the text', field('repository'), by, sorted(texts)


with concurrent.futures.ThreadPoolExecutor(24) as pool:
    found = list(pool.map(fetch, crates))

groups = collections.OrderedDict()  # each text is printed once, with all the libraries that bring it
bare = []
for name, version, kind, repo, by, texts in found:
    if not texts:
        bare.append(f'{name} {version} ({kind})  {repo}' + (f'  Made by {by}' if by else ''))
    for _, text in texts:
        groups.setdefault(re.sub(r'\s+', ' ', text), (text, []))[1].append(f'{name} {version}')

line = '=' * 80
parts = [
    f'Libraries inside the goose program of Brandy Agents, with their licences\n{len(found)} libraries from https://crates.io. '
    'Goose itself: GOOSE-LICENSE.txt.\nThe source of each one, also of those under MPL-2.0 and LGPL-3.0, is at '
    'https://crates.io/crates/<name>/<version>.\nThe goose program is the unchanged release, so anyone can build it again from '
    'https://github.com/aaif-goose/goose.\n',
    '\n'.join(f'{name} {version} ({kind})' for name, version, kind, *_ in found),
    f'{line}\nThese name their licence but bring no text of it. The texts are at https://spdx.org/licenses.\n\n' + '\n'.join(bare),
]
parts += [f'{line}\n{", ".join(names)}\n\n{text}' for text, names in groups.values()]
out.write_text('\n\n'.join(parts) + '\n', encoding='utf8')
print(len(found), 'libraries,', len(groups), 'texts,', out.stat().st_size, 'bytes')
