"""
ONNX Conversion Script for eKYC models.

Converts trained PyTorch YOLO models and VGGFace2 to ONNX format
for faster inference and lower memory usage.

Usage:
    # Convert all models
    python tools/convert_onnx.py --all

    # Convert specific model
    python tools/convert_onnx.py --model content_front
    python tools/convert_onnx.py --model content_back
    python tools/convert_onnx.py --model corner_front
    python tools/convert_onnx.py --model corner_back
    python tools/convert_onnx.py --model vggface2
    python tools/convert_onnx.py --model vggface2 --quantize int8
"""

import argparse
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

WEIGHTS_DIR = PROJECT_ROOT / "ekyc" / "models" / "weights"


def convert_yolo_to_onnx(model_name, input_size=640):
    """Convert a YOLOv5 .pt model to ONNX."""
    import torch
    import yolov5

    pt_path = WEIGHTS_DIR / f"{model_name}.pt"
    onnx_path = WEIGHTS_DIR / f"{model_name}.onnx"

    if not pt_path.exists():
        print(f"❌ Model not found: {pt_path}")
        return False

    print(f"Converting {pt_path} -> {onnx_path}")
    print(f"Input size: {input_size}x{input_size}")

    # Load model
    model = yolov5.load(str(pt_path))
    model.eval()

    # Create dummy input
    dummy_input = torch.randn(1, 3, input_size, input_size)

    # Export
    torch.onnx.export(
        model.model if hasattr(model, 'model') else model,
        dummy_input,
        str(onnx_path),
        opset_version=12,
        input_names=['images'],
        output_names=['output'],
        dynamic_axes={
            'images': {0: 'batch_size', 2: 'height', 3: 'width'},
            'output': {0: 'batch_size'}
        }
    )

    # Verify
    import onnx
    onnx_model = onnx.load(str(onnx_path))
    onnx.checker.check_model(onnx_model)

    file_size = os.path.getsize(onnx_path) / (1024 * 1024)
    print(f"✅ Exported: {onnx_path} ({file_size:.1f} MB)")
    return True


def convert_vggface2_to_onnx(quantize=None):
    """Convert VGGFace2 PyTorch model to ONNX, optionally with INT8 quantization."""
    import torch
    from ekyc.models.VGGFace2 import load_model

    pt_path = WEIGHTS_DIR / "vggface2_weights.pt"
    onnx_path = WEIGHTS_DIR / "vggface2.onnx"

    if not pt_path.exists():
        print(f"❌ VGGFace2 weights not found: {pt_path}")
        return False

    print(f"Converting VGGFace2: {pt_path} -> {onnx_path}")

    # Load model
    device = torch.device('cpu')
    model = load_model(device=device, pretrained=str(pt_path))
    model.eval()

    # Dummy input (1, 3, 160, 160) - standard face input size
    dummy_input = torch.randn(1, 3, 160, 160, device=device)

    # Export to ONNX
    torch.onnx.export(
        model,
        dummy_input,
        str(onnx_path),
        opset_version=12,
        input_names=['input'],
        output_names=['embedding'],
        dynamic_axes={
            'input': {0: 'batch_size'},
            'embedding': {0: 'batch_size'}
        }
    )

    # Verify
    import onnx
    onnx_model = onnx.load(str(onnx_path))
    onnx.checker.check_model(onnx_model)

    file_size = os.path.getsize(onnx_path) / (1024 * 1024)
    print(f"✅ Exported: {onnx_path} ({file_size:.1f} MB)")

    # Optional INT8 quantization
    if quantize == 'int8':
        int8_path = WEIGHTS_DIR / "vggface2_int8.onnx"
        print(f"Quantizing to INT8: {int8_path}")

        try:
            from onnxruntime.quantization import quantize_dynamic, QuantType

            quantize_dynamic(
                str(onnx_path),
                str(int8_path),
                weight_type=QuantType.QInt8,
            )

            file_size_int8 = os.path.getsize(int8_path) / (1024 * 1024)
            print(f"✅ INT8 model: {int8_path} ({file_size_int8:.1f} MB)")
            print(f"   Size reduction: {(1 - file_size_int8/file_size)*100:.1f}%")
        except ImportError:
            print("⚠️ onnxruntime.quantization not available. Install onnxruntime to quantize.")
        except Exception as e:
            print(f"❌ Quantization failed: {e}")

    return True


def convert_minifasnet_to_onnx():
    """Convert MiniFASNetV2 anti-spoofing model to ONNX."""
    import torch
    from ekyc.service.minifasnet import MiniFASNetV2

    pt_path = WEIGHTS_DIR / "2.7_80x80_MiniFASNetV2.pth"
    onnx_path = WEIGHTS_DIR / "MiniFASNetV2.onnx"

    if not pt_path.exists():
        print(f"❌ MiniFASNetV2 weights not found: {pt_path}")
        return False

    print(f"Converting MiniFASNetV2: {pt_path} -> {onnx_path}")

    device = torch.device('cpu')
    model = MiniFASNetV2(embedding_size=128, num_classes=3)
    state_dict = torch.load(str(pt_path), map_location=device)
    model.load_state_dict(state_dict)
    model.eval()

    # Input: (1, 3, 80, 80)
    dummy_input = torch.randn(1, 3, 80, 80, device=device)

    torch.onnx.export(
        model,
        dummy_input,
        str(onnx_path),
        opset_version=12,
        input_names=['input'],
        output_names=['output'],
        dynamic_axes={
            'input': {0: 'batch_size'},
            'output': {0: 'batch_size'}
        }
    )

    import onnx
    onnx_model = onnx.load(str(onnx_path))
    onnx.checker.check_model(onnx_model)

    file_size = os.path.getsize(onnx_path) / (1024 * 1024)
    print(f"✅ Exported: {onnx_path} ({file_size:.1f} MB)")
    return True


def main():
    parser = argparse.ArgumentParser(description="Convert eKYC models to ONNX")
    parser.add_argument("--model", type=str, default=None,
                        choices=[
                            "content_front", "content_back",
                            "corner_front", "corner_back",
                            "new_content_front", "new_content_back",
                            "new_corner_front", "new_corner_back",
                            "vggface2", "minifasnet",
                        ],
                        help="Model to convert")
    parser.add_argument("--all", action="store_true", help="Convert all available models")
    parser.add_argument("--quantize", type=str, default=None,
                        choices=["int8"],
                        help="Quantization type (only for vggface2)")
    parser.add_argument("--img-size", type=int, default=640,
                        help="Input image size for YOLO models")

    args = parser.parse_args()

    if not args.model and not args.all:
        parser.print_help()
        return

    yolo_models = [
        "content_front", "content_back",
        "corner_front", "corner_back",
        "new_content_front", "new_content_back",
        "new_corner_front", "new_corner_back",
    ]

    if args.all:
        # Convert all YOLO models that exist
        for model_name in yolo_models:
            if (WEIGHTS_DIR / f"{model_name}.pt").exists():
                convert_yolo_to_onnx(model_name, args.img_size)

        # Convert VGGFace2
        convert_vggface2_to_onnx(quantize="int8")

        # Convert MiniFASNet
        convert_minifasnet_to_onnx()

    elif args.model == "vggface2":
        convert_vggface2_to_onnx(quantize=args.quantize)

    elif args.model == "minifasnet":
        convert_minifasnet_to_onnx()

    elif args.model in yolo_models:
        convert_yolo_to_onnx(args.model, args.img_size)

    else:
        print(f"Unknown model: {args.model}")


if __name__ == "__main__":
    main()
