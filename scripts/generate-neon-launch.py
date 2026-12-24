"""Trim only the blank top and bottom from the approved neon PNG."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
with Image.open(root / "mobile/branding/Aluna-Neon-AppStore-1024.png") as original:
    if original.size != (1024, 1024) or original.mode != "RGB":
        raise ValueError("Expected the approved 1024 px RGB neon artwork")
    logo = original.crop((0, 352, 1024, 672))
    for relative in (
        "android/app/src/main/res/drawable-nodpi/aluna_neon_launch.png",
        "ios/App/App/Assets.xcassets/NeonLaunch.imageset/aluna-neon-launch.png",
    ):
        logo.save(root / relative, optimize=True)
