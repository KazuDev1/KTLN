import os
import sys

sys.stdout.reconfigure(encoding='utf-8')

print("=== THỐNG KÊ DUNG LƯỢNG CÁC THƯ MỤC LỚN TRÊN Ổ C: ===")

def get_dir_size(path):
    total = 0
    try:
        with os.scandir(path) as it:
            for entry in it:
                try:
                    if entry.is_file(follow_symlinks=False):
                        total += entry.stat(follow_symlinks=False).st_size
                    elif entry.is_dir(follow_symlinks=False):
                        total += get_dir_size(entry.path)
                except:
                    pass
    except:
        pass
    return total

print("\n1. Dung lượng các mục trong C:\\Users\\ADMIN:")
user_dir = r"C:\Users\ADMIN"
for item in os.listdir(user_dir):
    p = os.path.join(user_dir, item)
    if os.path.isdir(p):
        sz = get_dir_size(p) / (1024**3)
        if sz > 0.5: # chỉ hiện > 500MB
            print(f"   * {item}: {sz:.2f} GB")

print("\n2. Dung lượng các file/thư mục gốc C:\\:")
root = r"C:\\"
for item in os.listdir(root):
    p = os.path.join(root, item)
    try:
        if os.path.isfile(p):
            sz = os.path.getsize(p) / (1024**3)
            if sz > 0.5:
                print(f"   * File {item}: {sz:.2f} GB")
        elif os.path.isdir(p):
            # Scan top level without deep recursion on Windows system folders
            if item.lower() not in ['windows', 'program files', 'program files (x86)', 'system volume information', '$recycle.bin']:
                sz = get_dir_size(p) / (1024**3)
                if sz > 0.5:
                    print(f"   * Thư mục {item}: {sz:.2f} GB")
    except:
        pass
