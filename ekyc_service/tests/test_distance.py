"""Tests for distance metrics."""
import pytest
import torch
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ekyc.common.distance import (
    l1_distance,
    euclidean_distance,
    cosine_distance,
    find_threshold,
)


class TestL1Distance:
    def test_identical_vectors(self):
        x = torch.tensor([1.0, 2.0, 3.0])
        assert l1_distance(x, x).item() == 0.0

    def test_known_distance(self):
        x = torch.tensor([1.0, 0.0, 0.0])
        y = torch.tensor([0.0, 1.0, 0.0])
        assert l1_distance(x, y).item() == 2.0

    def test_mean_reduction(self):
        x = torch.tensor([1.0, 0.0, 0.0])
        y = torch.tensor([0.0, 1.0, 0.0])
        result = l1_distance(x, y, reduction="mean")
        assert abs(result.item() - 2.0 / 3.0) < 1e-5


class TestEuclideanDistance:
    def test_identical_vectors(self):
        x = torch.tensor([1.0, 2.0, 3.0])
        assert euclidean_distance(x, x).item() == 0.0

    def test_known_distance(self):
        x = torch.tensor([0.0, 0.0])
        y = torch.tensor([3.0, 4.0])
        assert abs(euclidean_distance(x, y).item() - 5.0) < 1e-5


class TestCosineDistance:
    def test_identical_vectors(self):
        x = torch.tensor([[1.0, 0.0, 0.0]])
        result = cosine_distance(x, x)
        assert abs(result.item()) < 1e-5  # angle = 0

    def test_orthogonal_vectors(self):
        x = torch.tensor([[1.0, 0.0]])
        y = torch.tensor([[0.0, 1.0]])
        result = cosine_distance(x, y)
        # Should be pi/2 ≈ 1.5708
        assert abs(result.item() - 1.5708) < 0.01


class TestFindThreshold:
    def test_vggface2_euclidean(self):
        threshold = find_threshold("VGG-Face2", "euclidean")
        assert threshold == 0.85

    def test_vggface2_cosine(self):
        threshold = find_threshold("VGG-Face2", "cosine")
        assert threshold == 0.40

    def test_unknown_model_returns_default(self):
        threshold = find_threshold("UnknownModel", "euclidean")
        assert threshold == 0.55

    def test_unknown_metric_returns_default(self):
        threshold = find_threshold("VGG-Face2", "unknown_metric")
        assert threshold == 0.6
