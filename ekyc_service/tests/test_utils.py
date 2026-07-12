"""Tests for utility functions."""
import pytest
import numpy as np
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ekyc.utils.utils import (
    class_Order,
    non_max_suppression_fast,
    get_center_point,
    order_points,
    four_point_transform,
    calculate_iou,
    resize_with_padding,
)


class TestClassOrder:
    def test_orders_by_class(self):
        boxes = [[10, 10, 50, 50], [20, 20, 60, 60], [5, 5, 30, 30]]
        categories = [2, 0, 1]
        result = class_Order(boxes, categories)
        assert result[0] == [20, 20, 60, 60]  # class 0
        assert result[1] == [5, 5, 30, 30]    # class 1
        assert result[2] == [10, 10, 50, 50]  # class 2

    def test_empty_input(self):
        result = class_Order([], [])
        assert result == []

    def test_single_element(self):
        boxes = [[10, 10, 50, 50]]
        categories = [0]
        result = class_Order(boxes, categories)
        assert result == [[10, 10, 50, 50]]


class TestGetCenterPoint:
    def test_basic_box(self):
        box = [0, 0, 100, 100]
        cx, cy = get_center_point(box)
        assert cx == 50
        assert cy == 50

    def test_offset_box(self):
        box = [10, 20, 50, 80]
        cx, cy = get_center_point(box)
        assert cx == 30
        assert cy == 50


class TestNonMaxSuppression:
    def test_no_overlap(self):
        boxes = np.array([[0, 0, 10, 10], [20, 20, 30, 30]])
        labels = [0, 1]
        result_boxes, result_labels = non_max_suppression_fast(boxes, labels, 0.5)
        assert len(result_boxes) == 2

    def test_empty_input(self):
        boxes = np.array([])
        labels = []
        result = non_max_suppression_fast(boxes, labels, 0.5)
        assert result == ([], [])


class TestOrderPoints:
    def test_orders_correctly(self):
        pts = np.array([[100, 0], [0, 0], [100, 100], [0, 100]], dtype="float32")
        rect = order_points(pts)
        # top-left should have smallest sum
        assert rect[0][0] == 0 and rect[0][1] == 0
        # bottom-right should have largest sum
        assert rect[2][0] == 100 and rect[2][1] == 100


class TestCalculateIoU:
    def test_perfect_overlap(self):
        box = [0, 0, 10, 10]
        assert calculate_iou(box, box) == 1.0

    def test_no_overlap(self):
        box1 = [0, 0, 10, 10]
        box2 = [20, 20, 30, 30]
        assert calculate_iou(box1, box2) == 0.0

    def test_partial_overlap(self):
        box1 = [0, 0, 10, 10]
        box2 = [5, 5, 15, 15]
        iou = calculate_iou(box1, box2)
        assert 0 < iou < 1
        # Intersection: 5*5=25, Union: 100+100-25=175
        assert abs(iou - 25 / 175) < 1e-6


class TestResizeWithPadding:
    def test_output_shape(self):
        img = np.zeros((100, 200, 3), dtype=np.uint8)
        result = resize_with_padding(img, (640, 640))
        assert result.shape == (640, 640, 3)

    def test_square_image(self):
        img = np.zeros((100, 100, 3), dtype=np.uint8)
        result = resize_with_padding(img, (640, 640))
        assert result.shape == (640, 640, 3)

    def test_preserves_content(self):
        img = np.ones((100, 200, 3), dtype=np.uint8) * 255
        result = resize_with_padding(img, (640, 640))
        # Center should have content (white)
        assert result[320, 320, 0] > 0


class TestFourPointTransform:
    def test_basic_transform(self):
        # Create a simple test image
        img = np.zeros((200, 200, 3), dtype=np.uint8)
        img[50:150, 50:150] = 255  # White square in center

        pts = np.array([[50, 50], [150, 50], [150, 150], [50, 150]], dtype="float32")
        result = four_point_transform(img, pts)

        assert result is not None
        assert result.shape[0] > 0
        assert result.shape[1] > 0
