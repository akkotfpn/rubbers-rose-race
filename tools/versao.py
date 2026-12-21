"""Carimba cada script do index.html com um hash do conteudo (?v=...).

Rodar antes de cada publicacao:  python tools/versao.py
Assim o navegador nunca mistura arquivos velhos (cache) com novos.
Os modulos ES sao versionados pelo importmap, sem mexer nos imports.
"""
import hashlib, json, pathlib, re
R = pathlib.Path(__file__).resolve().parent.parent
# ignora CR/LF para o hash nao depender do git/Windows
h = lambda p: hashlib.sha1((R / p).read_bytes().replace(b'\r\n', b'\n')).hexdigest()[:8]
s = (R / 'index.html').read_text(encoding='utf-8')
s = re.sub(r'<script src="(js/[\w/]+\.js)(?:\?v=\w+)?"', lambda m: f'<script src="{m[1]}?v={h(m[1])}"', s)
mods = sorted(p.relative_to(R).as_posix() for d in ('core', 'game', 'sprites', 'world') for p in (R / 'js' / d).glob('*.js'))
m = {'three': './js/lib/three.module.min.js', **{f'./{p}': f'./{p}?v={h(p)}' for p in mods if p != 'js/core/main.js'}}
s = re.sub(r'<script type="importmap">.*?</script>', lambda _: '<script type="importmap">\n' + json.dumps({'imports': m}, indent=1) + '\n</script>', s, flags=re.S)
s = re.sub(r'src="js/core/main\.js(?:\?v=\w+)?"', f'src="js/core/main.js?v={h("js/core/main.js")}"', s)
(R / 'index.html').write_text(s, encoding='utf-8', newline='\n')
print(len(mods), 'modulos versionados')
