"""
Fake Game Runner (Khong can DevTools / Khong can inject JS)
------------------------------------------------------------
Dung cho cac nhiem vu PLAY_ON_DESKTOP cua Discord:
Script se hoi Discord Public API de lay dung ten file .exe cua game (theo Application ID),
hoac nhan truc tiep ten file .exe ban cung cap, sau do tao mot tien trinh gia nhe
de Discord Desktop App tu dong nhan dien ban dang choi game do.

Vi du:
    python fake-game-runner.py --app-id 123456789012345678
    python fake-game-runner.py --exe "SomeGame.exe"
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path


def fetch_win32_exe(app_id: str) -> tuple[str, str]:
    url = f"https://discord.com/api/v9/applications/public?application_ids={app_id}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    if not data:
        raise RuntimeError(f"Khong tim thay application voi ID {app_id}")

    app = data[0]
    app_name = app.get("name", app_id)
    executables = app.get("executables", [])
    for item in executables:
        if item.get("os") == "win32" and item.get("name"):
            rel_exe = item["name"].lstrip(">").replace("/", os.sep)
            return app_name, rel_exe

    safe_name = "".join(c for c in app_name if c.isalnum()) or app_id
    return app_name, f"{safe_name}.exe"


def main():
    parser = argparse.ArgumentParser(description="Gia lap tien trinh game cho Discord Quest (PLAY_ON_DESKTOP)")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--app-id", help="Discord Application ID cua game trong Quest")
    group.add_argument("--exe", help="Ten hoac duong dan tuong doi file .exe (vd: Game.exe)")
    args = parser.parse_args()

    if args.app_id:
        print(f"[*] Dang lay thong tin game tu Discord API cho App ID: {args.app_id}...")
        app_name, rel_exe = fetch_win32_exe(args.app_id)
        print(f"[+] Game: {app_name} | Executable: {rel_exe}")
    else:
        app_name = args.exe
        rel_exe = args.exe.replace("/", os.sep)

    if not rel_exe.lower().endswith(".exe"):
        rel_exe += ".exe"

    temp_dir = Path(tempfile.mkdtemp(prefix="dc_quest_"))
    target_exe = temp_dir / rel_exe
    target_exe.parent.mkdir(parents=True, exist_ok=True)

    proc = None
    try:
        shutil.copy2(sys.executable, target_exe)
        print(f"[*] Khoi chay tien trinh gia tai: {target_exe}")
        print("[*] Hay mo Discord Desktop App va kiem tra trang thai 'Playing'. Nhan Ctrl+C de dung.")

        proc = subprocess.Popen(
            [str(target_exe), "-c", "import time; time.sleep(86400)"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        while proc.poll() is None:
            time.sleep(1)

    except KeyboardInterrupt:
        print("\n[*] Dang dung tien trinh gia...")
    finally:
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        shutil.rmtree(temp_dir, ignore_errors=True)
        print("[+] Da don dep xong.")


if __name__ == "__main__":
    main()
