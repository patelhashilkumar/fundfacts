"""Saves the finished pictures as WebP, in the sizes that the page uses."""
from pathlib import Path

from PIL import Image

Image.MAX_IMAGE_PIXELS = None
HERE = Path(__file__).parent
PAGE = HERE / "../../public/scene"
PAGE.mkdir(exist_ok=True)


def save(source, name, size=None, quality=74, keep_clear=False):
    picture = Image.open(HERE / "out" / source).convert("RGBA" if keep_clear else "RGB")
    if size:
        picture = picture.resize(size, Image.LANCZOS)
    picture.save(PAGE / f"{name}.webp", quality=quality, method=6)


for folder, name, frames, size in (("fund", "wide", 40, (1600, 900)), ("fund-tall", "tall", 24, (720, 1200))):
    for i in range(frames):
        save(f"{folder}/{i:03d}.png", f"{name}-{i:02d}", size, 66)
    save(f"{folder}-matte.png", f"{name}-matte", size, 80, keep_clear=True)
    (PAGE / f"{name}-lines.json").write_text((HERE / "out" / f"{folder}-lines.json").read_text())
