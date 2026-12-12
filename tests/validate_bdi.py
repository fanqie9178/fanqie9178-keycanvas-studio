#!/usr/bin/env python3
import re
import struct
import sys
import zipfile


def require(condition, message):
    if not condition:
        raise ValueError(message)


def main(path):
    with zipfile.ZipFile(path) as archive:
        require(archive.testzip() is None, "ZIP CRC check failed")
        names = set(archive.namelist())
        required = {
            "skin/Info.txt",
            "skin/demo.png",
            "skin/port/gen.ini",
            "skin/port/en_26.ini",
            "skin/port/py_9.ini",
            "skin/port/cand.cnd",
            "skin/port/res/default.css",
            "skin/port/res/panel.png",
            "skin/port/res/panel.til",
            "skin/port/res/keys.png",
            "skin/port/res/keys.til",
            "skin/port/res/glyphs.png",
            "skin/port/res/glyphs.til",
        }
        require(required <= names, f"missing package members: {sorted(required - names)}")

        manifest = archive.read("skin/Info.txt").decode("utf-8")
        require("SupportPlatform=I\r\n" in manifest, "package is not marked for iOS")
        css = archive.read("skin/port/res/default.css").decode("utf-8").replace("\r", "")
        style_ids = set(re.findall(r"^\[STYLE(\d+)\]$", css, re.M))
        style_count = int(re.search(r"^STYLE_NUM=(\d+)$", css, re.M).group(1))
        require(style_count == len(style_ids), "CSS style count does not match definitions")

        for layout_path in ("skin/port/en_26.ini", "skin/port/py_9.ini"):
            layout = archive.read(layout_path).decode("utf-8").replace("\r", "")
            declared = int(re.search(r"^KEY_NUM=(\d+)$", layout, re.M).group(1))
            key_count = len(re.findall(r"^\[KEY\d+\]$", layout, re.M))
            require(declared == key_count, f"{layout_path} key count is inconsistent")
            styles = re.findall(r"^(?:BACK_STYLE|FORE_STYLE)=(\d+)$", layout, re.M)
            require(all(style in style_ids for style in styles), f"{layout_path} references an undefined style")

        for image, tile in re.findall(r"^(?:NM_IMG|HL_IMG)=([\w]+),(\d+)$", css, re.M):
            image_path = f"skin/port/res/{image}.png"
            tile_path = f"skin/port/res/{image}.til"
            require(image_path in names and tile_path in names, f"missing image atlas: {image}")
            tile_text = archive.read(tile_path).decode("utf-8").replace("\r", "")
            tile_count = int(re.search(r"^TILE_NUM=(\d+)$", tile_text, re.M).group(1))
            require(1 <= int(tile) <= tile_count, f"{image} tile {tile} is out of range")

        for name in ("panel", "keys", "glyphs"):
            tile_text = archive.read(f"skin/port/res/{name}.til").decode("utf-8").replace("\r", "")
            rectangles = [
                tuple(map(int, rect))
                for rect in re.findall(r"^SOURCE_RECT=(\d+),(\d+),(\d+),(\d+)$", tile_text, re.M)
            ]
            tile_count = int(re.search(r"^TILE_NUM=(\d+)$", tile_text, re.M).group(1))
            png = archive.read(f"skin/port/res/{name}.png")
            require(png[:8] == b"\x89PNG\r\n\x1a\n", f"{name}.png is invalid")
            width, height = struct.unpack(">II", png[16:24])
            require(tile_count == len(rectangles), f"{name}.til tile count is inconsistent")
            require(
                all(x + w <= width and y + h <= height for x, y, w, h in rectangles),
                f"{name}.til contains out-of-bounds tiles",
            )

        sound_css_path = "skin/res/default.css"
        if sound_css_path in names:
            sound_css = archive.read(sound_css_path).decode("utf-8")
            sound_path = re.search(r"^PRESS_SOUND_PATH=(.+)$", sound_css, re.M)
            require(sound_path is not None, "sound path is missing from the package stylesheet")
            sound_name = f"skin/res/{sound_path.group(1).strip()}"
            require(sound_name in names, "referenced sound file is missing")
            sound = archive.read(sound_name)
            require(sound[:4] == b"FORM" and sound[8:12] == b"AIFF", "sound is not an AIFF file")
            comm = sound.find(b"COMM")
            ssnd = sound.find(b"SSND")
            require(comm >= 0 and ssnd >= 0, "AIFF is missing COMM or SSND chunk")
            channels, frames, bits = struct.unpack(">HIH", sound[comm + 8 : comm + 16])
            sound_bytes = struct.unpack(">I", sound[ssnd + 4 : ssnd + 8])[0] - 8
            require(channels in (1, 2) and bits == 16, "AIFF must be 16-bit mono or stereo")
            require(sound_bytes == frames * channels * 2, "AIFF sample data length is inconsistent")

        print(f"Valid BDI ZIP structure: {path}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python3 tests/validate_bdi.py <skin.bdi>")
    try:
        main(sys.argv[1])
    except (OSError, ValueError, zipfile.BadZipFile, AttributeError) as error:
        raise SystemExit(f"BDI validation failed: {error}") from error
