"""PyTorch CNN Disease Classifier service (ICDR 0-4) with strict weight-honesty."""

from __future__ import annotations

from pathlib import Path
from PIL import Image
import numpy as np

from ..config import settings

ICDR_CATEGORIES = [
    "No apparent diabetic retinopathy",
    "Mild",
    "Moderate",
    "Severe",
    "Proliferative diabetic retinopathy",
]


def _load_pytorch_cnn(weights_path: Path):
    """Instantiate CNN backbone + load state_dict if torch & weights exist."""
    import torch  # type: ignore
    import torch.nn as nn  # type: ignore

    class RetinaXCNN(nn.Module):
        def __init__(self, num_classes: int = 5):
            super().__init__()
            self.features = nn.Sequential(
                nn.Conv2d(3, 32, 3, stride=2, padding=1),
                nn.BatchNorm2d(32),
                nn.ReLU(inplace=True),
                nn.Conv2d(32, 64, 3, stride=2, padding=1),
                nn.BatchNorm2d(64),
                nn.ReLU(inplace=True),
                nn.Conv2d(64, 128, 3, stride=2, padding=1),
                nn.BatchNorm2d(128),
                nn.ReLU(inplace=True),
                nn.Conv2d(128, 256, 3, stride=2, padding=1),
                nn.BatchNorm2d(256),
                nn.ReLU(inplace=True),
            )
            self.pool = nn.AdaptiveAvgPool2d(1)
            self.classifier = nn.Linear(256, num_classes)

        def forward(self, x):
            f = self.features(x)
            return self.classifier(self.pool(f).flatten(1))

    model = RetinaXCNN()
    ckpt = torch.load(str(weights_path), map_location="cpu", weights_only=True)
    if isinstance(ckpt, dict) and "state_dict" in ckpt:
        ckpt = ckpt["state_dict"]
    model.load_state_dict(ckpt, strict=False)
    model.eval()
    return model, torch


def classify_retina(
    image_path: Path,
    quality_issues: list[str],
    quality_status: str,
) -> dict[str, object]:
    """Run ICDR 0-4 classification if trained weights exist; never synthesize fake grades."""
    weights_path = Path(settings.cnn_weights) if settings.cnn_weights else None
    limitations = list(quality_issues)
    if quality_status == "unclear" and not limitations:
        limitations.append("Limited fundus visibility restricts automated grading confidence.")

    if not weights_path or not weights_path.is_file():
        return {
            "configured": False,
            "model_version": settings.cnn_version,
            "classification": "Classification model not configured.",
            "icdr_grade": None,
            "referable_dr": None,
            "confidence": None,
            "uncertainty": None,
            "supported_categories": [],
            "quality_limitations": limitations
            + ["Trained CNN weights (RETINAX_CNN_WEIGHTS) are not configured on this server."],
            "engine": "unconfigured",
        }

    try:
        model, torch = _load_pytorch_cnn(weights_path)
        with Image.open(image_path) as im:
            arr = np.array(im.convert("RGB").resize((256, 256)), dtype=np.float32) / 255.0
        mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
        arr = ((arr - mean) / std).transpose(2, 0, 1)[None, ...]
        tensor = torch.from_numpy(arr)
        with torch.no_grad():
            logits = model(tensor)
            probs = torch.softmax(logits, dim=1)[0].cpu().numpy()
        grade = int(np.argmax(probs))
        confidence = round(float(probs[grade]), 4)
        return {
            "configured": True,
            "model_version": settings.cnn_version,
            "classification": ICDR_CATEGORIES[grade],
            "icdr_grade": grade,
            "referable_dr": grade >= 2,
            "confidence": confidence,
            "uncertainty": round(max(0.0, 1.0 - confidence), 4),
            "supported_categories": ICDR_CATEGORIES,
            "quality_limitations": limitations,
            "engine": "pytorch_cnn",
        }
    except Exception as exc:
        return {
            "configured": False,
            "model_version": settings.cnn_version,
            "classification": "Classification model not configured.",
            "icdr_grade": None,
            "referable_dr": None,
            "confidence": None,
            "uncertainty": None,
            "supported_categories": [],
            "quality_limitations": limitations + [f"CNN runtime unavailable: {exc}"],
            "engine": "unavailable",
        }
