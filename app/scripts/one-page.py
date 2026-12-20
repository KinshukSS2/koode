"""Turns the Expo web build into one self-contained HTML file.
Usage: python3 scripts/one-page.py <expo-export-folder> <output.html>   (needs: pip install fonttools)"""
import base64, glob, io, re, sys
from fontTools import subset
from fontTools.ttLib import TTFont

src, out = sys.argv[1:3]
js = open(glob.glob(f'{src}/_expo/static/js/web/*.js')[0]).read()
used = ('400Regular', '500Medium', '700Bold', '800ExtraBold', 'Feather.')

def inline(m):
    path = m.group(1)
    if not any(u in path for u in used):
        return '""'
    f = TTFont(src + path)
    if 'Feather' not in path:
        o = subset.Options(); o.layout_features = ['*']
        s = subset.Subsetter(o)
        s.populate(unicodes=[*range(0x20, 0x250), *range(0x2010, 0x2040), 0x20B9, 0x2605, 0x2713])
        s.subset(f)
    b = io.BytesIO(); f.save(b)
    return '"data:font/ttf;base64,' + base64.b64encode(b.getvalue()).decode() + '"'

js = re.sub(r'"(/assets/[^"]+\.ttf)"', inline, js).replace('</script', '<\\/script')
open(out, 'w').write('''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Koode cab sharing</title>
<meta name="claude:search" content="A phone-style app for sharing a cab from Kochi airport or a railway station. You post a trip, pick a sample rider going the same way, chat, meet, split the fare and rate the ride. Dark purple headers with a pink route line and a cab on a palm-lined road. Also known as a cab pooling, ride share or fare split app demo.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{color-scheme:light dark}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
html,body{height:100%}
body{margin:0;overflow:hidden;background:#2B1748}
#root{display:flex;height:100%;flex:1}
#root>p{margin:auto 28px;color:#fff;font:800 44px/1.1 system-ui,sans-serif}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
</style>
</head>
<body>
<div id="root"><p>Koode</p></div>
<script>''' + js + '''</script>
</body>
</html>
''')
