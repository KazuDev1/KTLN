"""
Training script for YOLOv5 models on new Vietnamese CCCD (2024+).

This script trains 4 separate YOLO models:
1. Corner detection (front) - Detects 4 corners of front CCCD
2. Corner detection (back) - Detects 4 corners of back CCCD
3. Content detection (front) - Detects text fields on front (11 classes)
4. Content detection (back) - Detects text fields on back (12 classes)

Dataset structure expected:
    datasets/
    ├── new_cccd_corner_front/
    │   ├── images/
    │   │   ├── train/
    │   │   └── val/
    │   └── labels/
    │       ├── train/
    │       └── val/
    ├── new_cccd_corner_back/
    │   ├── images/ ...
    │   └── labels/ ...
    ├── new_cccd_content_front/
    │   ├── images/ ...
    │   └── labels/ ...
    └── new_cccd_content_back/
        ├── images/ ...
        └── labels/ ...

Usage:
    python tools/training/train_yolo_new_cccd.py --task corner_front --epochs 100 --batch 16
    python tools/training/train_yolo_new_cccd.py --task content_front --epochs 200 --batch 8
    python tools/training/train_yolo_new_cccd.py --task corner_back --epochs 100 --batch 16
    python tools/training/train_yolo_new_cccd.py --task content_back --epochs 200 --batch 8
    python tools/training/train_yolo_new_cccd.py --task all --epochs 150 --batch 16
"""

import argparse
import os
import sys
import yaml
from pathlib import Path

# Add project root to path
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(PROJECT_ROOT))


# =============================================================================
# Dataset YAML configurations for each task
# =============================================================================

CORNER_FRONT_CONFIG = {
    "task_name": "corner_front",
    "model_output": "new_corner_front",
    "nc": 4,
    "names": ["top_left", "top_right", "bottom_left", "bottom_right"],
    "dataset_dir": "new_cccd_corner_front",
}

CORNER_BACK_CONFIG = {
    "task_name": "corner_back",
    "model_output": "new_corner_back",
    "nc": 4,
    "names": ["top_left", "top_right", "bottom_left", "bottom_right"],
    "dataset_dir": "new_cccd_corner_back",
}

CONTENT_FRONT_CONFIG = {
    "task_name": "content_front",
    "model_output": "new_content_front",
    "nc": 11,
    "names": [
        "id_number",           # 0
        "full_name",           # 1
        "date_of_birth",       # 2
        "gender",              # 3
        "nationality",         # 4
        "place_of_origin",     # 5
        "place_of_residence",  # 6
        "place_of_residence_2",# 7
        "expiry_date",         # 8
        "portrait",            # 9
        "card_type",           # 10
    ],
    "dataset_dir": "new_cccd_content_front",
}

CONTENT_BACK_CONFIG = {
    "task_name": "content_back",
    "model_output": "new_content_back",
    "nc": 12,
    "names": [
        "personal_identification",  # 0
        "issue_date",               # 1
        "issuing_authority",        # 2
        "expiry_date",              # 3
        "mrz",                      # 4
        "qr_code",                  # 5
        "fingerprint_left",         # 6
        "fingerprint_right",        # 7
        "address_line_1",           # 8
        "address_line_2",           # 9
        "place_of_birth",           # 10
        "date_of_birth_back",       # 11
    ],
    "dataset_dir": "new_cccd_content_back",
}

TASK_CONFIGS = {
    "corner_front": CORNER_FRONT_CONFIG,
    "corner_back": CORNER_BACK_CONFIG,
    "content_front": CONTENT_FRONT_CONFIG,
    "content_back": CONTENT_BACK_CONFIG,
}


def generate_dataset_yaml(config, datasets_root):
    """Generate YOLO dataset YAML file."""
    dataset_dir = os.path.join(datasets_root, config["dataset_dir"])
    
    yaml_content = {
        "path": dataset_dir,
        "train": "images/train",
        "val": "images/val",
        "nc": config["nc"],
        "names": config["names"],
    }
    
    yaml_path = os.path.join(datasets_root, f"{config['task_name']}.yaml")
    with open(yaml_path, 'w', encoding='utf-8') as f:
        yaml.dump(yaml_content, f, default_flow_style=False, allow_unicode=True)
    
    print(f"Generated dataset YAML: {yaml_path}")
    return yaml_path


def train_model(config, args):
    """Train a single YOLO model."""
    import yolov5
    
    datasets_root = os.path.join(PROJECT_ROOT, "datasets")
    os.makedirs(datasets_root, exist_ok=True)
    
    # Generate dataset YAML
    yaml_path = generate_dataset_yaml(config, datasets_root)
    
    # Check if dataset exists
    dataset_dir = os.path.join(datasets_root, config["dataset_dir"])
    if not os.path.exists(dataset_dir):
        print(f"\n{'='*60}")
        print(f"WARNING: Dataset directory not found: {dataset_dir}")
        print(f"Please prepare your dataset with the following structure:")
        print(f"  {dataset_dir}/")
        print(f"  ├── images/")
        print(f"  │   ├── train/  (training images)")
        print(f"  │   └── val/    (validation images)")
        print(f"  └── labels/")
        print(f"      ├── train/  (YOLO format .txt labels)")
        print(f"      └── val/    (YOLO format .txt labels)")
        print(f"\nClasses ({config['nc']}):")
        for i, name in enumerate(config['names']):
            print(f"  {i}: {name}")
        print(f"{'='*60}\n")
        
        if not args.force:
            print("Use --force to skip this check and attempt training anyway.")
            return None
    
    # Output directory
    output_dir = os.path.join(PROJECT_ROOT, "runs", "train", config["task_name"])
    weights_dir = os.path.join(PROJECT_ROOT, "ekyc", "models", "weights")
    
    print(f"\n{'='*60}")
    print(f"Training: {config['task_name']}")
    print(f"Classes: {config['nc']}")
    print(f"Dataset: {yaml_path}")
    print(f"Epochs: {args.epochs}")
    print(f"Batch size: {args.batch}")
    print(f"Image size: {args.img_size}")
    print(f"Base model: {args.base_model}")
    print(f"Output: {output_dir}")
    print(f"{'='*60}\n")
    
    # Train using yolov5
    from yolov5 import train as yolo_train
    
    train_args = [
        "--data", yaml_path,
        "--weights", args.base_model,
        "--epochs", str(args.epochs),
        "--batch-size", str(args.batch),
        "--img", str(args.img_size),
        "--project", os.path.join(PROJECT_ROOT, "runs", "train"),
        "--name", config["task_name"],
        "--exist-ok",
        "--cache",
    ]
    
    if args.device:
        train_args.extend(["--device", args.device])
    
    # Execute training
    yolo_train.run(
        data=yaml_path,
        weights=args.base_model,
        epochs=args.epochs,
        batch_size=args.batch,
        imgsz=args.img_size,
        project=os.path.join(PROJECT_ROOT, "runs", "train"),
        name=config["task_name"],
        exist_ok=True,
        cache=True,
        device=args.device or '',
    )
    
    # Copy best weights to models/weights/
    best_weights = os.path.join(output_dir, "weights", "best.pt")
    if os.path.exists(best_weights):
        import shutil
        dest = os.path.join(weights_dir, f"{config['model_output']}.pt")
        shutil.copy2(best_weights, dest)
        print(f"\n✅ Best weights copied to: {dest}")
    else:
        print(f"\n⚠️ Best weights not found at: {best_weights}")
    
    return output_dir


def main():
    parser = argparse.ArgumentParser(description="Train YOLO models for new CCCD (2024+)")
    parser.add_argument("--task", type=str, required=True,
                        choices=["corner_front", "corner_back", "content_front", "content_back", "all"],
                        help="Which model to train")
    parser.add_argument("--epochs", type=int, default=150, help="Number of training epochs")
    parser.add_argument("--batch", type=int, default=16, help="Batch size")
    parser.add_argument("--img-size", type=int, default=640, help="Input image size")
    parser.add_argument("--base-model", type=str, default="yolov5s.pt",
                        help="Base YOLOv5 model (yolov5s.pt, yolov5m.pt, etc.)")
    parser.add_argument("--device", type=str, default=None,
                        help="Device to train on (cpu, 0, 0,1, etc.)")
    parser.add_argument("--force", action="store_true",
                        help="Force training even if dataset not found")
    
    args = parser.parse_args()
    
    if args.task == "all":
        tasks = ["corner_front", "corner_back", "content_front", "content_back"]
    else:
        tasks = [args.task]
    
    for task in tasks:
        config = TASK_CONFIGS[task]
        print(f"\n{'#'*60}")
        print(f"# Starting training: {task}")
        print(f"{'#'*60}")
        train_model(config, args)
    
    print("\n✅ All training tasks completed!")


if __name__ == "__main__":
    main()
