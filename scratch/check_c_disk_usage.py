import os
import sys

sys.stdout.reconfigure(encoding='utf-8')

paths = [
    r"C:\DockerDesktopWSL",
    os.path.expandvars(r"%LOCALAPPDATA%\Docker\wsl"),
    os.path.expandvars(r"%LOCALAPPDATA%\Temp")
]

print("=== KIỂM TRA DUNG LƯỢNG DOCKER & TEMP TRÊN Ổ C: ===")
for p in paths:
    if os.path.exists(p):
        total_size = 0
        file_count = 0
        for dirpath, dirnames, filenames in os.walk(p):
            for f in filenames:
                fp = os.path.join(dirpath, f)
                try:
                    total_size += os.path.getsize(fp)
                    file_count += 1
                except:
                    pass
        print(f"[+] Thư mục: {p}")
        print(f"    --> Tổng dung lượng: {total_size / (1024**3):.2f} GB ({file_count} files)")
    else:
        print(f"[-] Không tồn tại: {p}")
