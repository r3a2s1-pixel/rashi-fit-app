"""Verify RashFit's unsigned iPhone archive in place, without extracting or running it."""

import json
import plistlib
import re
import stat
import struct
import sys
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

APP = "Payload/RashFit.app/"
PUBLIC = Path(__file__).resolve().parents[1] / "public"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_macho(binary):
    # Apple mach-o/loader.h. ARM64 alone also matches Apple Silicon simulators.
    magic, cpu, _, kind, count, size, _, _ = struct.unpack_from("<8I", binary)
    require((magic, cpu, kind) == (0xFEEDFACF, 0x0100000C, 2),
            "Expected a thin arm64 Mach-O executable")
    offset, end = 32, 32 + size
    require(end <= len(binary), "Truncated load commands")
    platforms = []
    has_entry = False
    for _ in range(count):
        cmd, length = struct.unpack_from("<II", binary, offset)
        require(length >= 8 and offset + length <= end, "Invalid Mach-O load command")
        if cmd == 0x32:  # LC_BUILD_VERSION
            require(length >= 24, "Invalid build version command")
            platforms.append(struct.unpack_from("<I", binary, offset + 8)[0])
        elif cmd == 0x80000028:  # LC_MAIN
            require(length >= 24, "Invalid executable entry command")
            entry = struct.unpack_from("<Q", binary, offset + 8)[0]
            has_entry = end <= entry < len(binary)
        elif cmd == 0x1D:  # LC_CODE_SIGNATURE
            require(length >= 16 and struct.unpack_from("<I", binary, offset + 12)[0] == 0,
                    "Expected an unsigned app executable")
        offset += length
    require(offset == end and has_entry, "Missing or invalid executable entry point")
    require(platforms == [2], "Expected PLATFORM_IOS for a physical device")


class Shell(HTMLParser):
    def __init__(self):
        super().__init__()
        self.resources = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        src = attrs.get("src")
        if tag == "link" and attrs.get("rel") in ("stylesheet", "preload", "modulepreload"):
            src = attrs.get("href")
        if src and not src.startswith("data:"):
            url = urlsplit(src)
            require(not url.scheme and not url.netloc, "Remote resource in app shell")
            self.resources.add(unquote(url.path).lstrip("/"))


def check_web(read):
    config = json.loads(read("capacitor.config.json"))
    server = config.get("server", {})
    require(config.get("appId") == "com.rashi.rashfit" and config.get("appName") == "RashFit",
            "Wrong Capacitor app identity")
    require("url" not in server and not server.get("allowNavigation") and
            not server.get("cleartext") and server.get("hostname", "localhost") == "localhost",
            "Unexpected Capacitor server configuration")
    shell = Shell()
    shell.feed(read("public/index.html").decode("utf-8"))
    shell.close()
    for suffix in (".js", ".css"):
        require(any(path.startswith("_next/static/") and path.endswith(suffix)
                    for path in shell.resources), f"Missing local {suffix} reference")
    for path in shell.resources:
        read("public/" + path)
    assets = [PUBLIC / "mark.svg", PUBLIC / "today.webp"]
    for folder in ("art", "thumbnails"):
        images = list((PUBLIC / folder).rglob("*.webp"))
        require(images, f"Missing source illustrations in {folder}")
        assets.extend(images)
    for path in assets:
        name = "public/" + path.relative_to(PUBLIC).as_posix()
        require(read(name) == path.read_bytes(), f"Changed asset: {name}")
    print(f"Verified {len(shell.resources)} shell resources and {len(assets)} brand and workout assets")


def validate(ipa):
    names = set()
    for item in ipa.infolist():
        name = item.filename
        path = PurePosixPath(name)
        require(name == "Payload/" or name.startswith(APP), f"Unexpected path: {name}")
        require(name.rstrip("/") == path.as_posix() and ".." not in path.parts and
                "\\" not in name and not stat.S_ISLNK(item.external_attr >> 16),
                f"Unsafe archive path: {name}")
        require(name not in names, f"Duplicate archive entry: {name}")
        names.add(name)
        require(not name.startswith(APP + "_CodeSignature/") and
                not path.name.startswith(".env") and path.suffix.lower() not in
                (".p12", ".p8", ".pem", ".cer", ".key", ".mobileprovision", ".provisionprofile"),
                f"Unexpected signing or private file: {name}")
    require(ipa.testzip() is None, "Archive failed CRC verification")

    def read(name):
        require(APP + name in names, f"Missing bundle file: {name}")
        data = ipa.read(APP + name)
        require(data, f"Empty bundle file: {name}")
        return data

    info = plistlib.loads(read("Info.plist"))
    expected = {
        "CFBundleIdentifier": "com.rashi.rashfit",
        "CFBundleDisplayName": "RashFit",
        "CFBundleShortVersionString": "1.0.0",
        "CFBundlePackageType": "APPL",
        "CFBundleSupportedPlatforms": ["iPhoneOS"],
    }
    for key, value in expected.items():
        require(info.get(key) == value, f"Unexpected {key}, expected {value}")
    require(re.fullmatch(r"[1-9][0-9]*", info["CFBundleVersion"]), "Invalid build number")
    require(1 in info["UIDeviceFamily"], "Missing iPhone device family")
    executable = info["CFBundleExecutable"]
    binary = read(executable)
    require("/" not in executable and ipa.getinfo(APP + executable).external_attr >> 16 & 0o111,
            "App binary lacks executable permissions")
    check_macho(binary)
    require(info.get("NSBluetoothAlwaysUsageDescription") and
            "bluetooth-central" in info.get("UIBackgroundModes", []),
            "Missing heart rate Bluetooth support")
    require(b"RashFitHeartPlugin" in binary, "Heart rate plugin is missing")
    read("Assets.car")
    icon = info["CFBundleIcons"]["CFBundlePrimaryIcon"]
    require(icon.get("CFBundleIconName") or icon.get("CFBundleIconFiles"), "Missing app icon")
    for key in ("UILaunchStoryboardName", "UIMainStoryboardFile"):
        if key == "UIMainStoryboardFile" and key not in info:
            continue
        storyboard = info[key] + ".storyboardc/Info.plist"
        require(any(n.endswith("/" + storyboard) for n in names), f"Missing {storyboard}")
    check_web(read)
    print(f"Verified {APP}{executable} - unsigned arm64 iPhoneOS, "
          f"RashFit {info['CFBundleShortVersionString']} ({info['CFBundleVersion']})")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/validate-ipa.py path/to/RashFit.ipa")
    with ZipFile(sys.argv[1]) as archive:
        validate(archive)
