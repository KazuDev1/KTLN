#!/usr/bin/env python3
"""Generate clearly marked MẪU DEMO eKYC sample images (FRONT, BACK, SELFIE) for local test seeding."""

from __future__ import annotations

import json
import os
import sys
import textwrap
from PIL import Image, ImageDraw, ImageFont


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    )
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def initials(full_name: str) -> str:
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return "ND"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


def draw_demo_ribbon(draw: ImageDraw.ImageDraw, width: int, y: int, label: str, accent: tuple[int, int, int]) -> None:
    font_small = load_font(16, bold=True)
    draw.rounded_rectangle([(28, y), (width - 28, y + 34)], radius=8, fill=accent)
    draw.text((44, y + 7), label, font=font_small, fill=(255, 255, 255))


def draw_avatar_figure(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    gender: str,
    label_initials: str,
) -> None:
    x1, y1, x2, y2 = box
    cx = (x1 + x2) // 2
    cy = (y1 + y2) // 2
    bg = (224, 242, 254) if gender == "MALE" else (252, 231, 243)
    fg = (29, 78, 216) if gender == "MALE" else (190, 24, 93)
    skin = (245, 214, 186)

    draw.rounded_rectangle([x1, y1, x2, y2], radius=14, fill=bg, outline=(191, 219, 254), width=2)
    head_r = (x2 - x1) // 5
    head_cy = y1 + (y2 - y1) // 3
    draw.ellipse([cx - head_r, head_cy - head_r, cx + head_r, head_cy + head_r], fill=skin, outline=fg, width=2)
    shoulder_w = int((x2 - x1) * 0.34)
    shoulder_top = head_cy + head_r + 8
    draw.chord(
        [cx - shoulder_w, shoulder_top, cx + shoulder_w, y2 + 40],
        start=180,
        end=360,
        fill=fg,
    )
    font_tag = load_font(18, bold=True)
    draw.text((x1 + 12, y2 - 30), label_initials, font=font_tag, fill=(255, 255, 255))


def render_front(item: dict, out_path: str) -> None:
    w, h = 960, 600
    img = Image.new("RGB", (w, h), (248, 250, 252))
    draw = ImageDraw.Draw(img)

    # Card border & subtle header
    draw.rounded_rectangle([(12, 12), (w - 12, h - 12)], radius=24, fill=(255, 255, 255), outline=(203, 213, 225), width=3)
    draw.rounded_rectangle([(12, 12), (w - 12, 108)], radius=24, fill=(239, 246, 255))
    draw.rectangle([(12, 84), (w - 12, 108)], fill=(239, 246, 255))

    f_title = load_font(24, bold=True)
    f_sub = load_font(16, bold=True)
    f_label = load_font(16, bold=False)
    f_value = load_font(22, bold=True)
    f_id = load_font(28, bold=True)
    f_wm = load_font(18, bold=True)

    draw.text((36, 30), "THẺ ĐỊNH DANH MẪU — MẶT TRƯỚC (DEMO)", font=f_title, fill=(30, 64, 175))
    draw.text((36, 66), "HỒ SƠ MINH HỌA EKYC • KHÔNG PHẢI GIẤY TỜ THẬT", font=f_sub, fill=(100, 116, 139))

    badge_box = (w - 234, 32, w - 32, 74)
    draw.rounded_rectangle([(badge_box[0], badge_box[1]), (badge_box[2], badge_box[3])], radius=10, fill=(254, 243, 199), outline=(245, 158, 11), width=2)
    draw.text(((badge_box[0] + badge_box[2]) // 2, (badge_box[1] + badge_box[3]) // 2), "MẪU THỬ NGHIỆM", font=f_wm, fill=(180, 83, 9), anchor="mm")

    # Portrait box
    draw_avatar_figure(draw, (38, 138, 258, 428), item["gender"], initials(item["fullName"]))

    # Info fields
    x_info = 290
    draw.text((x_info, 134), "Số định danh (đã che):", font=f_label, fill=(100, 116, 139))
    draw.text((x_info, 158), item["citizenIdMasked"], font=f_id, fill=(185, 28, 28))

    draw.text((x_info, 206), "Họ và tên:", font=f_label, fill=(100, 116, 139))
    draw.text((x_info, 230), item["fullName"].upper(), font=f_value, fill=(15, 23, 42))

    draw.text((x_info, 276), "Ngày sinh:", font=f_label, fill=(100, 116, 139))
    draw.text((x_info, 300), item["dobDisplay"], font=f_value, fill=(15, 23, 42))

    draw.text((x_info + 260, 276), "Giới tính:", font=f_label, fill=(100, 116, 139))
    draw.text((x_info + 260, 300), item["genderDisplay"], font=f_value, fill=(15, 23, 42))

    draw.text((x_info, 346), "Quốc tịch:", font=f_label, fill=(100, 116, 139))
    draw.text((x_info, 370), "Việt Nam", font=f_value, fill=(15, 23, 42))

    draw.text((x_info, 414), "Địa chỉ thường trú (mẫu):", font=f_label, fill=(100, 116, 139))
    wrapped = textwrap.wrap(item["address"], width=48)[:2]
    for idx, line in enumerate(wrapped):
        draw.text((x_info, 438 + idx * 28), line, font=load_font(20, bold=True), fill=(15, 23, 42))

    draw_demo_ribbon(draw, w, h - 62, "PERA DEMO EKYC • DỮ LIỆU MẪU PHỤC VỤ KIỂM THỬ HỆ THỐNG", (37, 99, 235))
    img.save(out_path, format="PNG")


def render_back(item: dict, out_path: str) -> None:
    w, h = 960, 600
    img = Image.new("RGB", (w, h), (248, 250, 252))
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle([(12, 12), (w - 12, h - 12)], radius=24, fill=(255, 255, 255), outline=(203, 213, 225), width=3)
    draw.rounded_rectangle([(12, 12), (w - 12, 108)], radius=24, fill=(239, 246, 255))
    draw.rectangle([(12, 84), (w - 12, 108)], fill=(239, 246, 255))

    f_title = load_font(24, bold=True)
    f_sub = load_font(16, bold=True)
    f_label = load_font(16, bold=False)
    f_value = load_font(21, bold=True)
    f_mrz = load_font(20, bold=True)

    draw.text((36, 30), "THẺ ĐỊNH DANH MẪU — MẶT SAU (DEMO)", font=f_title, fill=(30, 64, 175))
    draw.text((36, 66), "HỒ SƠ MINH HỌA EKYC • KHÔNG PHẢI GIẤY TỜ THẬT", font=f_sub, fill=(100, 116, 139))

    # Decorative demo chip
    draw.rounded_rectangle([(52, 146), (176, 242)], radius=12, fill=(254, 240, 138), outline=(202, 138, 4), width=2)
    draw.line([(94, 146), (94, 242)], fill=(202, 138, 4), width=2)
    draw.line([(134, 146), (134, 242)], fill=(202, 138, 4), width=2)
    draw.line([(52, 194), (176, 194)], fill=(202, 138, 4), width=2)

    draw.text((216, 142), "Ngày cấp:", font=f_label, fill=(100, 116, 139))
    draw.text((216, 166), item["issueDateDisplay"], font=f_value, fill=(15, 23, 42))

    draw.text((480, 142), "Có giá trị đến:", font=f_label, fill=(100, 116, 139))
    draw.text((480, 166), item["expiryDateDisplay"], font=f_value, fill=(15, 23, 42))

    draw.text((216, 212), "Nơi cấp:", font=f_label, fill=(100, 116, 139))
    draw.text((216, 236), "Cục Cảnh sát QLHC về TTXH (Dữ liệu mẫu)", font=f_value, fill=(15, 23, 42))

    # Demo MRZ-style strip
    draw.rounded_rectangle([(38, 308), (w - 38, 492)], radius=14, fill=(241, 245, 249), outline=(203, 213, 225), width=2)
    draw.text((60, 326), "MÃ THAM CHIẾU DEMO", font=f_sub, fill=(100, 116, 139))
    draw.text((60, 362), f"DEMO<<PERA<<{item['refCode']}<<<<<<<<<<<<<<<<<<<<<<", font=f_mrz, fill=(51, 65, 85))
    draw.text((60, 400), f"{item['citizenIdMasked']}<<VNM<<{item['dobCompact']}<<<<<<<<<<<<", font=f_mrz, fill=(51, 65, 85))
    draw.text((60, 442), f"TRẠNG THÁI EKYC: {item['ekycStatus']}", font=f_sub, fill=(37, 99, 235))

    draw_demo_ribbon(draw, w, h - 62, "PERA DEMO EKYC • MẪU MẶT SAU DÙNG CHO KIỂM THỬ", (37, 99, 235))
    img.save(out_path, format="PNG")


def render_selfie(item: dict, out_path: str) -> None:
    w, h = 640, 640
    img = Image.new("RGB", (w, h), (241, 245, 249))
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle([(16, 16), (w - 16, h - 16)], radius=24, fill=(255, 255, 255), outline=(203, 213, 225), width=3)
    draw.ellipse([(140, 84), (500, 444)], fill=(239, 246, 255), outline=(59, 130, 246), width=4)
    draw_avatar_figure(draw, (205, 130, 435, 400), item["gender"], initials(item["fullName"]))

    f_name = load_font(24, bold=True)
    f_sub = load_font(17, bold=True)
    draw.text((48, 474), item["fullName"], font=f_name, fill=(15, 23, 42))
    draw.text((48, 510), f"Ảnh chân dung mẫu (DEMO) • {item['citizenIdMasked']}", font=f_sub, fill=(100, 116, 139))

    draw_demo_ribbon(draw, w, h - 66, "PERA DEMO SELFIE • CHỈ DÙNG KIỂM THỬ", (16, 185, 129))
    img.save(out_path, format="PNG")


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: generate-demo-ekyc-images.py <output_dir>", file=sys.stderr)
        return 1

    out_root = sys.argv[1]
    os.makedirs(out_root, exist_ok=True)
    payload = json.loads(sys.stdin.buffer.read().decode("utf-8"))

    for item in payload:
        user_dir = os.path.join(out_root, item["key"])
        os.makedirs(user_dir, exist_ok=True)
        render_front(item, os.path.join(user_dir, "front.png"))
        render_back(item, os.path.join(user_dir, "back.png"))
        render_selfie(item, os.path.join(user_dir, "selfie.png"))

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
