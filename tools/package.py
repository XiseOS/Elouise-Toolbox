"""Build the two files distributed through GitHub Releases, using only Python."""
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = "https://github.com/XiseOS/Elouise-Toolbox"
MODULE = "elouise-toolbox"
DIRS = ("assets", "data", "lang", "licenses", "packs", "scripts", "styles", "templates")


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def build():
    manifest = json.loads((ROOT / "module.json").read_bytes())
    version = manifest["version"]
    require(manifest["id"] == MODULE, "The installed module ID must stay the same.")
    require(re.fullmatch(r"(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){2}", version),
            "Use a numeric major.minor.patch version.")
    require(manifest["manifest"] == f"{REPO}/releases/latest/download/module.json",
            "Keep the manifest URL stable so existing installations can update.")
    manifest["download"] = f"{REPO}/releases/download/v{version}/{MODULE}.zip"
    manifest_bytes = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode()

    files = {"README.md": ROOT / "README.md"}
    for folder in DIRS:
        root = ROOT / folder
        require(root.is_dir(), f"Missing package directory: {folder}")
        for path in root.rglob("*"):
            name = path.relative_to(ROOT).as_posix()
            require(not path.is_symlink(), f"Unexpected symbolic link: {name}")
            if not path.is_file() or path.name in {"LOCK", "LOG", "LOG.old", "Thumbs.db"}:
                continue
            if name.startswith(("assets/fx/licensed/", "assets/fx/found/")):
                continue
            if any(part.startswith(".") for part in Path(name).parts):
                continue
            if path.suffix == ".json":
                json.loads(path.read_bytes())
            files[name] = path

    required = [*manifest["esmodules"], *manifest["styles"], manifest["readme"],
                "licenses/necromancer-thrall-helper-MIT.txt", "licenses/GPL-2.0.txt",
                "assets/CREDITS.md", *[lang["path"] for lang in manifest["languages"]]]
    for pack in manifest["packs"]:
        folder = pack["path"]
        current = f"{folder}/CURRENT"
        require(current in files, f"Missing compendium index: {current}")
        required.append(f"{folder}/{files[current].read_text().strip()}")
        require(any(name.startswith(folder + "/") and name.endswith((".ldb", ".log"))
                    for name in files), f"Missing compendium data: {folder}")
    for name in required:
        require(name in files and files[name].stat().st_size > 0, f"Missing file: {name}")

    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    archive = out / f"{MODULE}.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        # Fixed timestamps keep repeated builds of the same files reproducible.
        for name in ["module.json", *sorted(files)]:
            data = manifest_bytes if name == "module.json" else files[name].read_bytes()
            info = zipfile.ZipInfo(name)
            info.external_attr = 0o100644 << 16
            codec = zipfile.ZIP_STORED if name.endswith((".webp", ".webm")) else zipfile.ZIP_DEFLATED
            z.writestr(info, data, compress_type=codec)
    (out / "module.json").write_bytes(manifest_bytes)
    print(f"{MODULE} v{version}, {len(files) + 1} files, {archive.stat().st_size} bytes")


if __name__ == "__main__":
    build()
