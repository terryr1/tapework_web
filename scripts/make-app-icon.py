"""
Generates Tapework's app icon: the black reel with "tapework" printed on it,
on the app's red accent color.

Two outputs, drawn from the same geometry:

  flat     A single 1024x1024 PNG (red background, reel, letters, soft shadow).
           Used by iOS versions before 26 and as the App Store fallback.

  layered  An Icon Composer document (AppIcon.icon) for iOS 26: a solid red
           background fill, plus a "Reel" glass group holding two layers, the
           black reel (with a see-through center hole) and the white letters.
           iOS adds the Liquid Glass highlights and shadow itself.

The reel geometry matches the in-app reel (app/components/mixtape/reel.tsx),
scaled up: center hole at 35% of the radius (cut through to the red, unlike
the app's grey hole), letters 20 degrees apart, each letter drawn upright and
then rotated about the reel's center, 8pt in from the edge at the app's
76.5pt reel size.

Usage:
    python3 scripts/make-app-icon.py flat    <Quicksand_600SemiBold.ttf> <output.png>
    python3 scripts/make-app-icon.py layered <Quicksand_600SemiBold.ttf> <output AppIcon.icon dir>
    python3 scripts/make-app-icon.py splash  <Quicksand_600SemiBold.ttf> assets/images/splash-icon.png
           (launch screen: red reel, white letters, transparent; shown on black)
    python3 scripts/make-app-icon.py android <Quicksand_600SemiBold.ttf> assets/images/android-icon-foreground.png
           (Android adaptive icon foreground; app.json adds the red background)

Needs Pillow (pip install pillow). The font comes from the
@expo-google-fonts/quicksand npm package (600SemiBold/Quicksand_600SemiBold.ttf).
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ACCENT_RED = (255, 36, 0)        # #FF2400, the app's accent color
REEL_BLACK = (0, 0, 0)
LETTER_WHITE = (255, 255, 255)

ICON_SIZE = 1024
SUPERSAMPLE = 4                  # draw at 4x, then downscale for smooth edges
REEL_FRACTION = 0.74             # reel diameter as a share of the icon width

# In-app reel reference: 76.5pt reel, 8pt letters, letters 8pt in from the edge
APP_REEL_SIZE = 76.5
APP_FONT_SIZE = 8
APP_TEXT_INSET = 8
HOLE_FRACTION = 0.35
LETTER_STEP_DEGREES = 20

# The 8-letter arc spans 140 degrees. Center it on the top-left diagonal
# (315 degrees clockwise from the top).
ARC_CENTER_DEGREES = 315


def draw_reel_and_letters(font_path: str):
    """Returns (reel, letters) as 1024x1024 RGBA layers on transparency.

    reel:    black disc with the center hole cut out (transparent)
    letters: white "tapework" letters only
    """
    size = ICON_SIZE * SUPERSAMPLE
    center = size / 2
    reel_radius = size * REEL_FRACTION / 2
    scale = (reel_radius * 2) / APP_REEL_SIZE

    font_size = APP_FONT_SIZE * scale
    text_radius = reel_radius - APP_TEXT_INSET * scale
    hole_radius = reel_radius * HOLE_FRACTION

    # Reel: an opaque black ring, transparent outside and in the hole
    reel_mask = Image.new("L", (size, size), 0)
    mask_draw = ImageDraw.Draw(reel_mask)
    mask_draw.ellipse(
        [center - reel_radius, center - reel_radius,
         center + reel_radius, center + reel_radius],
        fill=255,
    )
    mask_draw.ellipse(
        [center - hole_radius, center - hole_radius,
         center + hole_radius, center + hole_radius],
        fill=0,
    )
    reel = Image.new("RGBA", (size, size), REEL_BLACK + (0,))
    reel.putalpha(reel_mask)

    # Letters: white glyphs on transparency
    letters_mask = Image.new("L", (size, size), 0)
    font = ImageFont.truetype(font_path, int(round(font_size)))
    text = "tapework"
    first_angle = ARC_CENTER_DEGREES - LETTER_STEP_DEGREES * (len(text) - 1) / 2

    for index, letter in enumerate(text):
        angle = first_angle + index * LETTER_STEP_DEGREES  # clockwise from the top

        # Draw the letter upright on its own tile, centered on the tile
        tile_size = int(font_size * 2)
        tile = Image.new("L", (tile_size, tile_size), 0)
        ImageDraw.Draw(tile).text(
            (tile_size / 2, tile_size / 2), letter,
            font=font, fill=255, anchor="mm",
        )

        # Rotate it to face outward at its angle (PIL rotates counterclockwise)
        tile = tile.rotate(-angle, resample=Image.BICUBIC, expand=True)

        radians = math.radians(angle)
        x = center + text_radius * math.sin(radians)
        y = center - text_radius * math.cos(radians)
        letters_mask.paste(
            255,
            (int(round(x - tile.width / 2)), int(round(y - tile.height / 2))),
            mask=tile,
        )

    letters = Image.new("RGBA", (size, size), LETTER_WHITE + (0,))
    letters.putalpha(letters_mask)

    return (
        reel.resize((ICON_SIZE, ICON_SIZE), Image.LANCZOS),
        letters.resize((ICON_SIZE, ICON_SIZE), Image.LANCZOS),
    )


def make_flat(font_path: str, out_path: str) -> None:
    reel, letters = draw_reel_and_letters(font_path)
    icon = Image.new("RGB", (ICON_SIZE, ICON_SIZE), ACCENT_RED)

    # Soft drop shadow under the reel, like the floating album art. The
    # layered icon leaves this out: iOS 26 draws its own shadow.
    shadow = reel.getchannel("A").point(lambda a: int(a * 0.35))
    shadow = shadow.transform(
        shadow.size, Image.AFFINE, (1, 0, 0, 0, 1, -int(ICON_SIZE * 0.018)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(ICON_SIZE * 0.03))
    icon.paste((0, 0, 0), mask=shadow)

    icon.paste(reel, mask=reel)
    icon.paste(letters, mask=letters)

    # iOS app icons must be exactly 1024x1024, square and with no transparency
    icon.save(out_path, "PNG")
    print(f"Wrote {out_path} ({ICON_SIZE}x{ICON_SIZE})")


def make_splash(font_path: str, out_path: str) -> None:
    """The launch screen logo: the reel in red with white letters, on
    transparency. app.json puts it on black, which shows through the hole."""
    reel, letters = draw_reel_and_letters(font_path)
    red_reel = Image.new("RGBA", reel.size, ACCENT_RED + (255,))
    red_reel.putalpha(reel.getchannel("A"))
    splash = Image.new("RGBA", reel.size, (0, 0, 0, 0))
    splash.alpha_composite(red_reel)
    splash.alpha_composite(letters)
    # Trim to the reel, so app.json's imageWidth is the reel's width
    splash = splash.crop(splash.getbbox())
    splash.save(out_path, "PNG")
    print(f"Wrote {out_path} ({splash.width}x{splash.height})")


def make_android(font_path: str, out_path: str) -> None:
    """Android adaptive icon foreground: the black reel and white letters on
    transparency. app.json sets the red background. Android shows the middle
    72 of the 108dp canvas (and may crop it to a circle of 66dp), so the reel
    is shrunk to the same share of the visible icon as on iOS."""
    reel, letters = draw_reel_and_letters(font_path)
    layer = Image.new("RGBA", reel.size, (0, 0, 0, 0))
    layer.alpha_composite(reel)
    layer.alpha_composite(letters)
    visible = ICON_SIZE * 72 / 108
    shrunk = layer.resize((int(visible), int(visible)), Image.LANCZOS)
    foreground = Image.new("RGBA", (ICON_SIZE, ICON_SIZE), (0, 0, 0, 0))
    offset = (ICON_SIZE - shrunk.width) // 2
    foreground.alpha_composite(shrunk, (offset, offset))
    foreground.save(out_path, "PNG")
    print(f"Wrote {out_path} ({ICON_SIZE}x{ICON_SIZE})")


def srgb(rgb) -> str:
    """Icon Composer color string, e.g. srgb:1.00000,0.14118,0.00000,1.00000"""
    r, g, b = (component / 255 for component in rgb)
    return f"srgb:{r:.5f},{g:.5f},{b:.5f},1.00000"


def make_layered(font_path: str, out_dir: str) -> None:
    reel, letters = draw_reel_and_letters(font_path)

    assets = os.path.join(out_dir, "Assets")
    os.makedirs(assets, exist_ok=True)
    reel.save(os.path.join(assets, "Reel.png"), "PNG")
    letters.save(os.path.join(assets, "Letters.png"), "PNG")

    icon = {
        # Background: the app's accent red. Kept in dark mode too: iOS would
        # otherwise swap in a dark grey, leaving a black reel on near-black.
        # (Set only through specializations, as Icon Composer writes it: a
        # top-level "fill" next to these makes iOS ignore the dark entry.)
        "fill-specializations": [
            {"value": {"solid": srgb(ACCENT_RED)}},
            {"appearance": "dark", "value": {"solid": srgb(ACCENT_RED)}},
        ],
        "groups": [
            {
                "name": "Reel",
                # Layers are listed front to back
                "layers": [
                    {"name": "Letters", "image-name": "Letters.png", "glass": False},
                    {"name": "Reel", "image-name": "Reel.png", "glass": True},
                ],
                # Light the reel and its letters as one glass object
                "lighting": "combined",
                "specular": True,
                # Opaque reel: translucency made the black pick up the red
                "translucency": {"enabled": False, "value": 0.5},
                "shadow": {"kind": "neutral", "opacity": 0.5},
            }
        ],
        "supported-platforms": {"squares": "shared", "circles": ["watchOS"]},
    }

    with open(os.path.join(out_dir, "icon.json"), "w") as f:
        json.dump(icon, f, indent=2)
    print(f"Wrote {out_dir} (icon.json, Assets/Reel.png, Assets/Letters.png)")


if __name__ == "__main__":
    modes = {"flat": make_flat, "layered": make_layered, "splash": make_splash, "android": make_android}
    if len(sys.argv) != 4 or sys.argv[1] not in modes:
        sys.exit(__doc__)
    mode, font, out = sys.argv[1:]
    modes[mode](font, out)
