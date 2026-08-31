import os
import sys

sys.stdout.reconfigure(encoding='utf-8')

print("=== TÌM KIẾM CÁC FILE ẢO .VHDX TRÊN Ổ C: ===")
search_roots = [
    os.path.expandvars(r"%LOCALAPPDATA%\Docker"),
    os.path.expandvars(r"%LOCALAPPDATA%\Packages"),
    os.path.expandvars(r"%USERPROFILE%"),
    r"C:\ProgramData\Docker"
]

found_vhdx = []
for root in search_roots:
    if os.path.exists(root):
        for dirpath, dirnames, filenames in os.walk(root):
            for f in filenames:
                if f.endswith(".vhdx"):
                    fp = os.path.join(dirpath, f)
                    try:
                        sz = os.path.getsize(fp) / (1024**3)
                        found_vhdx.append((fp, sz))
                    except:
                        pass

for path, size in sorted(found_vhdx, key=lambda x: x[1], reverse=True):
    print(f"[+] File: {path} --> {size:.2f} GB")
