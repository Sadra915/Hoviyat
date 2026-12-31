#!/usr/bin/env python3
"""Split a HOVIYAT Telegram Web K preview APK into recovery packages.

The APK identifies itself as a visual preview only; this script preserves it as
reference material and does not connect or patch the production HOVIYAT app.
"""
from __future__ import annotations
import argparse, hashlib, json, re, shutil, zipfile
from collections import defaultdict
from pathlib import Path, PurePosixPath


def digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def safe_source_path(source: str) -> Path:
    source = re.sub(r"^[A-Za-z][A-Za-z0-9+.-]*://", "", source.replace("\\", "/").split("?", 1)[0]).lstrip("/")
    while source.startswith("../"):
        source = source[3:]
    parts = []
    for part in PurePosixPath(source).parts:
        if part in ("", ".", ".."):
            continue
        parts.append(re.sub(r'[<>:"|?*\x00-\x1f]', "_", part))
    return Path(*parts) if parts else Path("_unnamed_source_")


def write_json(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def safe_extract(apk: Path, target: Path):
    target.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(apk) as z:
        bad = z.testzip()
        if bad:
            raise RuntimeError(f"Corrupt APK member: {bad}")
        root = target.resolve()
        for item in z.infolist():
            dest = (target / item.filename).resolve()
            if root not in dest.parents and dest != root:
                raise RuntimeError(f"Unsafe archive path: {item.filename}")
            if item.is_dir():
                dest.mkdir(parents=True, exist_ok=True)
            else:
                dest.parent.mkdir(parents=True, exist_ok=True)
                with z.open(item) as src, dest.open("wb") as dst:
                    shutil.copyfileobj(src, dst)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("apk", type=Path)
    p.add_argument("--out", type=Path, default=Path("HOVIYAT_APK_RECOVERY"))
    a = p.parse_args()
    apk = a.apk.resolve()
    out = a.out.resolve()
    if not apk.is_file():
        raise SystemExit(f"APK not found: {apk}")
    if out.exists():
        shutil.rmtree(out)
    tmp = out / "_unpacked"
    safe_extract(apk, tmp)
    public = tmp / "assets" / "public"
    if not public.is_dir():
        raise SystemExit("assets/public is missing; unexpected APK structure")

    web = out / "01_WEB_RUNTIME" / "assets" / "public"
    maps = out / "02_SOURCE_MAPS" / "assets" / "public"
    for file in public.rglob("*"):
        if not file.is_file():
            continue
        rel = file.relative_to(public)
        dest = maps / rel if file.suffix == ".map" else web / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(file, dest)

    recovered = out / "03_RECOVERED_SOURCE"
    variants = defaultdict(list)
    missing = []
    map_index = []
    for file in public.rglob("*.map"):
        obj = json.loads(file.read_text(encoding="utf-8"))
        sources, contents = obj.get("sources", []), obj.get("sourcesContent", [])
        contents += [None] * max(0, len(sources) - len(contents))
        map_index.append({"map": file.relative_to(public).as_posix(), "sources": len(sources),
                          "embedded": sum(c is not None for c in contents)})
        for source, content in zip(sources, contents):
            record = {"map": file.relative_to(public).as_posix(), "source": source}
            if content is None:
                missing.append(record)
            else:
                rel = safe_source_path(source).as_posix()
                variants[rel].append((hashlib.sha256(content.encode()).hexdigest(), content, record))

    index, conflicts = [], 0
    for rel, entries in variants.items():
        entries.sort(key=lambda x: (-len(x[1]), x[2]["map"]))
        chosen = entries[0]
        dest = recovered / "files" / Path(rel)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(chosen[1], encoding="utf-8")
        row = {"path": rel, "sha256": chosen[0], "source_map": chosen[2]["map"]}
        unique = {entry[0] for entry in entries}
        if len(unique) > 1:
            conflicts += 1
            row["conflicting_versions"] = len(unique)
            for entry in entries[1:]:
                variant = recovered / "conflicts" / Path(entry[2]["map"]).stem / Path(rel)
                variant.parent.mkdir(parents=True, exist_ok=True)
                variant.write_text(entry[1], encoding="utf-8")
        index.append(row)
    write_json(recovered / "SOURCE_INDEX.json", {"restored_unique_paths": len(index),
                "conflicting_paths": conflicts, "files": sorted(index, key=lambda x: x["path"])})
    write_json(recovered / "SOURCES_WITHOUT_CONTENT.json", missing)
    write_json(maps / "SOURCE_MAP_INDEX.json", {"map_count": len(map_index), "maps": map_index})

    cap = out / "04_CAPACITOR_BRIDGE"
    for name in ("native-bridge.js", "capacitor.config.json", "capacitor.plugins.json"):
        src = tmp / "assets" / name
        if src.exists():
            cap.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, cap / name)

    native = out / "05_ANDROID_PACKAGE"
    for item in tmp.iterdir():
        if item.name != "assets":
            dest = native / item.name
            if item.is_dir():
                shutil.copytree(item, dest)
            else:
                shutil.copy2(item, dest)
    for item in (tmp / "assets").iterdir():
        if item.name in ("public", "native-bridge.js", "capacitor.config.json", "capacitor.plugins.json"):
            continue
        dest = native / "assets" / item.name
        if item.is_dir():
            shutil.copytree(item, dest)
        else:
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, dest)

    info = (public / "BUILD_INFO.txt").read_text(encoding="utf-8", errors="replace")
    cfg = json.loads((tmp / "assets" / "capacitor.config.json").read_text(encoding="utf-8"))
    summary = {"input": {"name": apk.name, "bytes": apk.stat().st_size, "sha256": digest(apk)},
               "capacitor": cfg, "build_info": info, "source_maps": len(map_index),
               "source_entries": sum(x["sources"] for x in map_index),
               "embedded_sources": sum(x["embedded"] for x in map_index),
               "recovered_unique_paths": len(index), "conflicts": conflicts,
               "sources_without_content": len(missing)}
    write_json(out / "APK_RECOVERY_MANIFEST.json", summary)
    shutil.rmtree(tmp)

    for package in ("01_WEB_RUNTIME", "02_SOURCE_MAPS", "03_RECOVERED_SOURCE",
                    "04_CAPACITOR_BRIDGE", "05_ANDROID_PACKAGE"):
        archive = out / f"{package}.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as z:
            for file in sorted((out / package).rglob("*")):
                if file.is_file():
                    z.write(file, Path(package) / file.relative_to(out / package))
        with zipfile.ZipFile(archive) as z:
            bad = z.testzip()
            if bad:
                raise RuntimeError(f"Output archive failed verification: {archive}: {bad}")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
