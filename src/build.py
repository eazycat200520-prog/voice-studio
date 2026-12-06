import re, sys, pathlib
root = pathlib.Path(__file__).parent
html = (root/'index.html').read_text(encoding='utf-8')
css = (root/'app.css').read_text(encoding='utf-8')
html = html.replace('<link rel="stylesheet" href="app.css">', '<style>\n' + css + '\n</style>')
for name in ['config', 'engines', 'voicechange', 'app']:
    js = (root/f'js/{name}.js').read_text(encoding='utf-8')
    tag = f'<script src="js/{name}.js"></script>'
    assert tag in html, tag
    html = html.replace(tag, '<script>\n' + js + '\n</script>')
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent/'index.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding='utf-8')
print('built', len(html))
