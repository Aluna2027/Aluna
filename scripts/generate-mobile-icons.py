"""Generate launcher assets from the two approved source PNGs without redrawing the artwork."""
import argparse
from pathlib import Path
import shutil

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
IOS_ICON = ROOT / "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
ANDROID_RES = ROOT / "android/app/src/main/res"
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def source_image(path, size):
    with Image.open(path) as image:
        if image.format != "PNG" or image.size != (size, size):
            raise ValueError(f"{path.name} must be a {size}×{size} PNG")
        if image.convert("RGBA").getchannel("A").getextrema() != (255, 255):
            raise ValueError(f"{path.name} must have an opaque black background")
        return image.convert("RGB")


def inset_artwork(image, canvas_size, artwork_size, *, transparent=False):
    mode = "RGBA" if transparent else "RGB"
    fill = (0, 0, 0, 0) if transparent else (0, 0, 0)
    canvas = Image.new(mode, (canvas_size, canvas_size), fill)
    artwork = image.resize((artwork_size, artwork_size), Image.Resampling.LANCZOS)
    padding = (canvas_size - artwork_size) // 2
    canvas.paste(artwork.convert(mode), (padding, padding))
    return canvas


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_directory", type=Path)
    args = parser.parse_args()
    ios_source = args.source_directory / "Aluna-Neon-AppStore-1024.png"
    android_source = args.source_directory / "Aluna-Neon-GooglePlay-512.png"
    ios = source_image(ios_source, 1024)
    android = source_image(android_source, 512)

    # The universal iOS asset already uses the approved canvas. Opaque RGB is required.
    with Image.open(ios_source) as original:
        if original.mode == "RGB":
            shutil.copyfile(ios_source, IOS_ICON)
        else:
            ios.save(IOS_ICON)
    for density, multiplier in DENSITIES.items():
        dest = ANDROID_RES / f"mipmap-{density}"
        legacy_size = round(48 * multiplier)
        square = inset_artwork(android, legacy_size, round(44 * multiplier))
        circle = inset_artwork(android, legacy_size, round(42 * multiplier))
        square.save(dest / "ic_launcher.png")
        circle.save(dest / "ic_launcher_round.png")
        # Android masks a 108 dp foreground. A 60 dp artwork canvas keeps the
        # horizontal lettering within the centered 66 dp safe circle.
        inset_artwork(android, round(108 * multiplier), round(60 * multiplier),
                      transparent=True).save(dest / "ic_launcher_foreground.png")
    (ANDROID_RES / "values/ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources><color name="ic_launcher_background">#000000</color></resources>\n',
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
