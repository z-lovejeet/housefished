"""Downloads the real-room photos listed in eval/real_files.json into data/, checks each file and unpacks the archives.
Run: python tools/get_data.py   Safe to stop and start again. Needs about 16 GB free, 7.3 GB of it for the downloads themselves."""
import hashlib
import json
import subprocess
import sys
import tarfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def fingerprint(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "md5").hexdigest()


def unpack(path: Path) -> None:
    folder = path.parent / path.name.split(".")[0]
    done = folder / ".done"
    if done.exists():
        return
    folder.mkdir(exist_ok=True)
    if path.suffix == ".zip":
        with zipfile.ZipFile(path) as z:
            z.extractall(folder)
    else:
        with tarfile.open(path) as t:
            t.extractall(folder, filter="data")          # refuses links and paths that lead outside the folder
    done.touch()


def fetch(file: dict) -> str:
    path = (DATA / file["to"]).resolve()
    if ROOT not in path.parents:
        raise ValueError(f"{file['to']} is outside the project")
    path.parent.mkdir(parents=True, exist_ok=True)
    good = path.with_name(path.name + ".checked")
    if not good.exists():
        for attempt in range(3):
            done = path.exists() and path.stat().st_size == file["size"]
            if not done:
                subprocess.run(["curl", "-sS", "-L", "--fail", "-C", "-", "--retry", "5", "--retry-delay", "3", "-A", "room-size-research/1.0", "-o", str(path), file["url"]], check=True)
            if (not file["size"] or path.stat().st_size == file["size"]) and (not file.get("md5") or fingerprint(path) == file["md5"]):
                break
            path.unlink()
        else:
            raise RuntimeError(f"{file['to']} doesn't match its published size or fingerprint")
        good.touch()
    if file.get("unpack"):
        unpack(path)
    return f"{file['to']}  {path.stat().st_size / 1e6:.0f} MB  {'fingerprint matches' if file.get('md5') else 'size matches' if file['size'] else 'downloaded'}"


def main() -> None:
    files = sorted(json.loads((ROOT / "eval/real_files.json").read_text())["files"], key=lambda f: f["size"] or 1e8)
    failed = 0
    with ThreadPoolExecutor(6) as pool:
        for job in [pool.submit(fetch, f) for f in files]:
            try:
                print(job.result(), flush=True)
            except Exception as error:                    # one bad file shouldn't stop the others
                failed += 1
                print("FAILED", error, flush=True)
    print("all done" if not failed else f"{failed} files failed", flush=True)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
