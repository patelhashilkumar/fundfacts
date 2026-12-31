# The pictures behind the page

Made with [Blender](https://www.blender.org) 4.5 as a Python package, so no window is needed. Everything is built by the script: no models, photos or AI pictures were used. An NVIDIA card is expected; change `OPTIX` in `kit.py` for another one.

```bash
python3.11 -m venv venv
venv/bin/pip install bpy==4.5.18 pillow
venv/bin/python mountains.py mode=seq n=40
venv/bin/python mountains.py mode=matte rows=4
venv/bin/python mountains.py mode=seq tall=1 n=24
venv/bin/python mountains.py mode=matte tall=1 rows=4
venv/bin/python save.py
```

The results land in `out/`. The last script saves them as WebP in the page's `scene/` folder. Add `k=0.4 spp=24` for a quick draft.

When `public/funds.json` changes, run all of this again: the ridges are drawn from those prices, and a test checks that they still match.
