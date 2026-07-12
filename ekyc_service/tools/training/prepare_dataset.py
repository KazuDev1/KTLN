"""
Dataset preparation helper for new Vietnamese CCCD (2024+) YOLO training.

This script helps organize and validate your labeled dataset into the
YOLO format required for training.

Expected input: Images + YOLO format labels (.txt files)
Each label file has one line per object:
    <class_id> <x_center> <y_center> <width> <height>
    (all values normalized to [0, 1])

Usage:
    # Prepare corner front dataset
    python tools/training/prepare_dataset.py \
        --source /path/to/raw/labeled/data \
        --task corner_front \
        --split 0.8

    # Validate existing dataset
    python tools/training/prepare_dataset.py \
        --task content_front \
        --validate-only
"""

import argparse
import os
import sys
import shutil
import random
from pathlib import Path
from collections import Counter

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

# Class definitions for each task
TASK_CLASSES = {
    "corner_front": {
        "nc": 4,
        "names": ["top_left", "top_right", "bottom_left", "bottom_right"],
    },
    "corner_back": {
        "nc": 4,
        "names": ["top_left", "top_right", "bottom_left", "bottom_right"],
    },
    "content_front": {
        "nc": 11,
        "names": [
            "id_number", "full_name", "date_of_birth", "gender",
            "nationality", "place_of_origin", "place_of_residence",
            "place_of_residence_2", "expiry_date", "portrait", "card_type",
        ],
    },
    "content_back": {
        "nc": 12,
        "names": [
            "personal_identification", "issue_date", "issuing_authority",
            "expiry_date", "mrz", "qr_code", "fingerprint_left",
            "fingerprint_right", "address_line_1", "address_line_2",
            "place_of_birth", "date_of_birth_back",
        ],
    },
}

DATASET_DIR_MAP = {
    "corner_front": "new_cccd_corner_front",
    "corner_back": "new_cccd_corner_back",
    "content_front": "new_cccd_content_front",
    "content_back": "new_cccd_content_back",
}

IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.bmp', '.tiff', '.webp'}


def prepare_dataset(source_dir, task, split_ratio=0.8):
    """
    Prepare dataset from a flat directory of images + labels into YOLO structure.
    
    Args:
        source_dir: Directory containing images and corresponding .txt label files
        task: One of corner_front, corner_back, content_front, content_back
        split_ratio: Train/val split ratio (default 0.8 = 80% train, 20% val)
    """
    datasets_root = os.path.join(PROJECT_ROOT, "datasets")
    dataset_name = DATASET_DIR_MAP[task]
    dataset_dir = os.path.join(datasets_root, dataset_name)
    
    # Create directory structure
    for split in ["train", "val"]:
        os.makedirs(os.path.join(dataset_dir, "images", split), exist_ok=True)
        os.makedirs(os.path.join(dataset_dir, "labels", split), exist_ok=True)
    
    # Find all image files
    source_path = Path(source_dir)
    image_files = []
    for ext in IMAGE_EXTENSIONS:
        image_files.extend(source_path.glob(f"*{ext}"))
        image_files.extend(source_path.glob(f"*{ext.upper()}"))
    
    # Filter: only include images that have corresponding label files
    valid_pairs = []
    missing_labels = []
    for img_path in image_files:
        label_path = img_path.with_suffix('.txt')
        if label_path.exists():
            valid_pairs.append((img_path, label_path))
        else:
            missing_labels.append(img_path.name)
    
    if not valid_pairs:
        print(f"ERROR: No valid image+label pairs found in {source_dir}")
        print(f"Make sure each image has a corresponding .txt label file.")
        return
    
    print(f"Found {len(valid_pairs)} valid image+label pairs")
    if missing_labels:
        print(f"WARNING: {len(missing_labels)} images without labels (skipped)")
    
    # Shuffle and split
    random.shuffle(valid_pairs)
    split_idx = int(len(valid_pairs) * split_ratio)
    train_pairs = valid_pairs[:split_idx]
    val_pairs = valid_pairs[split_idx:]
    
    print(f"Train: {len(train_pairs)}, Val: {len(val_pairs)}")
    
    # Copy files
    for split_name, pairs in [("train", train_pairs), ("val", val_pairs)]:
        for img_path, label_path in pairs:
            shutil.copy2(str(img_path), os.path.join(dataset_dir, "images", split_name, img_path.name))
            shutil.copy2(str(label_path), os.path.join(dataset_dir, "labels", split_name, label_path.name))
    
    print(f"\n✅ Dataset prepared at: {dataset_dir}")
    print(f"   Train images: {os.path.join(dataset_dir, 'images', 'train')}")
    print(f"   Val images:   {os.path.join(dataset_dir, 'images', 'val')}")
    
    # Validate
    validate_dataset(task)


def validate_dataset(task):
    """Validate an existing dataset for correctness."""
    datasets_root = os.path.join(PROJECT_ROOT, "datasets")
    dataset_name = DATASET_DIR_MAP[task]
    dataset_dir = os.path.join(datasets_root, dataset_name)
    task_config = TASK_CLASSES[task]
    
    print(f"\n{'='*60}")
    print(f"Validating dataset: {task} ({dataset_name})")
    print(f"Expected classes: {task_config['nc']}")
    for i, name in enumerate(task_config['names']):
        print(f"  {i}: {name}")
    print(f"{'='*60}")
    
    errors = []
    warnings = []
    class_counts = Counter()
    total_objects = 0
    
    for split in ["train", "val"]:
        images_dir = os.path.join(dataset_dir, "images", split)
        labels_dir = os.path.join(dataset_dir, "labels", split)
        
        if not os.path.exists(images_dir):
            errors.append(f"Missing directory: {images_dir}")
            continue
        if not os.path.exists(labels_dir):
            errors.append(f"Missing directory: {labels_dir}")
            continue
        
        image_files = set()
        for ext in IMAGE_EXTENSIONS:
            for f in Path(images_dir).glob(f"*{ext}"):
                image_files.add(f.stem)
            for f in Path(images_dir).glob(f"*{ext.upper()}"):
                image_files.add(f.stem)
        
        label_files = {f.stem for f in Path(labels_dir).glob("*.txt")}
        
        # Check for images without labels
        missing_labels = image_files - label_files
        if missing_labels:
            warnings.append(f"{split}: {len(missing_labels)} images without labels")
        
        # Check for labels without images
        orphan_labels = label_files - image_files
        if orphan_labels:
            warnings.append(f"{split}: {len(orphan_labels)} labels without images")
        
        # Validate label contents
        for label_file in Path(labels_dir).glob("*.txt"):
            with open(label_file, 'r') as f:
                for line_num, line in enumerate(f, 1):
                    line = line.strip()
                    if not line:
                        continue
                    parts = line.split()
                    if len(parts) != 5:
                        errors.append(f"{label_file.name}:{line_num}: Expected 5 values, got {len(parts)}")
                        continue
                    
                    try:
                        cls_id = int(parts[0])
                        x, y, w, h = float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4])
                    except ValueError:
                        errors.append(f"{label_file.name}:{line_num}: Invalid number format")
                        continue
                    
                    if cls_id < 0 or cls_id >= task_config['nc']:
                        errors.append(
                            f"{label_file.name}:{line_num}: Class {cls_id} out of range [0, {task_config['nc']-1}]"
                        )
                    
                    for val, name in [(x, 'x'), (y, 'y'), (w, 'w'), (h, 'h')]:
                        if val < 0 or val > 1:
                            warnings.append(
                                f"{label_file.name}:{line_num}: {name}={val} outside [0,1]"
                            )
                    
                    class_counts[cls_id] += 1
                    total_objects += 1
        
        print(f"\n{split}: {len(image_files)} images, {len(label_files)} labels")
    
    # Print class distribution
    print(f"\nClass distribution ({total_objects} total objects):")
    for cls_id in range(task_config['nc']):
        count = class_counts.get(cls_id, 0)
        name = task_config['names'][cls_id]
        bar = '█' * min(count // 5, 40)
        print(f"  {cls_id:2d} {name:30s}: {count:5d} {bar}")
    
    # Missing classes
    missing_classes = [i for i in range(task_config['nc']) if class_counts.get(i, 0) == 0]
    if missing_classes:
        warnings.append(f"Missing classes: {missing_classes}")
    
    # Print results
    if errors:
        print(f"\n❌ ERRORS ({len(errors)}):")
        for e in errors[:20]:
            print(f"  - {e}")
        if len(errors) > 20:
            print(f"  ... and {len(errors) - 20} more")
    
    if warnings:
        print(f"\n⚠️ WARNINGS ({len(warnings)}):")
        for w in warnings[:20]:
            print(f"  - {w}")
        if len(warnings) > 20:
            print(f"  ... and {len(warnings) - 20} more")
    
    if not errors and not warnings:
        print("\n✅ Dataset validation passed!")
    elif not errors:
        print("\n✅ Dataset validation passed with warnings.")
    else:
        print("\n❌ Dataset validation failed. Please fix errors before training.")


def create_sample_structure(task):
    """Create empty dataset directory structure with README."""
    datasets_root = os.path.join(PROJECT_ROOT, "datasets")
    dataset_name = DATASET_DIR_MAP[task]
    dataset_dir = os.path.join(datasets_root, dataset_name)
    task_config = TASK_CLASSES[task]
    
    for split in ["train", "val"]:
        os.makedirs(os.path.join(dataset_dir, "images", split), exist_ok=True)
        os.makedirs(os.path.join(dataset_dir, "labels", split), exist_ok=True)
    
    # Create README
    readme = f"""# Dataset: {task} ({dataset_name})

## Classes ({task_config['nc']}):
"""
    for i, name in enumerate(task_config['names']):
        readme += f"  {i}: {name}\n"
    
    readme += """
## Label Format (YOLO):
Each .txt file corresponds to an image with the same name.
Each line: <class_id> <x_center> <y_center> <width> <height>
All coordinates are normalized to [0, 1].

## Example:
0 0.5 0.3 0.1 0.05
1 0.5 0.4 0.3 0.04

## Labeling Tools:
- LabelImg: https://github.com/heartexlabs/labelImg
- Roboflow: https://roboflow.com
- CVAT: https://cvat.ai
"""
    
    with open(os.path.join(dataset_dir, "README.md"), 'w', encoding='utf-8') as f:
        f.write(readme)
    
    print(f"✅ Created dataset structure at: {dataset_dir}")


def main():
    parser = argparse.ArgumentParser(description="Prepare dataset for new CCCD YOLO training")
    parser.add_argument("--source", type=str, default=None,
                        help="Source directory with images + labels")
    parser.add_argument("--task", type=str, required=True,
                        choices=list(TASK_CLASSES.keys()) + ["all"],
                        help="Which task to prepare")
    parser.add_argument("--split", type=float, default=0.8,
                        help="Train/val split ratio (default: 0.8)")
    parser.add_argument("--validate-only", action="store_true",
                        help="Only validate existing dataset")
    parser.add_argument("--create-structure", action="store_true",
                        help="Create empty dataset directory structure")
    
    args = parser.parse_args()
    
    tasks = list(TASK_CLASSES.keys()) if args.task == "all" else [args.task]
    
    for task in tasks:
        if args.create_structure:
            create_sample_structure(task)
        elif args.validate_only:
            validate_dataset(task)
        elif args.source:
            prepare_dataset(args.source, task, args.split)
        else:
            print("ERROR: --source is required unless using --validate-only or --create-structure")
            sys.exit(1)


if __name__ == "__main__":
    main()
