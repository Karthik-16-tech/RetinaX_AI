"""Pydantic data contracts for RetinaX Medical AI backend endpoints."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


QualityGrade = Literal["clear", "minor_issues", "unclear"]


class QualityCheckMetric(BaseModel):
    name: str
    label: str
    passed: bool
    value: str
    detail: str


class QualityAssessmentResponse(BaseModel):
    analysis_id: str
    eye_side: str
    status: QualityGrade
    headline: str
    message: str
    recommended_action: Literal["continue", "enhance_and_analyze", "limited_visibility"]
    quality_score: float | None = Field(default=None, ge=0.0, le=1.0)
    is_fundus_image: bool
    resolution: tuple[int, int]
    engine: str
    issues: list[str]
    metrics: list[QualityCheckMetric]
    enhanced_available: bool = False
    enhanced_url: str | None = None


class UploadResponse(BaseModel):
    analysis_id: str
    access_token: str
    eye_side: str
    available_sides: list[str]
    original_url: str
    quality: QualityAssessmentResponse


class EnhanceResponse(BaseModel):
    analysis_id: str
    eye_side: str
    engine: str
    original_url: str
    enhanced_url: str
    green_channel_url: str
    fundus_mask_url: str
    reassessed_quality: QualityAssessmentResponse


class ClassifyResponse(BaseModel):
    analysis_id: str
    eye_side: str
    configured: bool
    model_version: str
    classification: str
    icdr_grade: int | None = None
    referable_dr: bool | None = None
    confidence: float | None = None
    uncertainty: float | None = None
    supported_categories: list[str]
    quality_limitations: list[str]
    engine: str


class DetectedStructure(BaseModel):
    id: str
    label: str
    source: Literal["unet_model", "image_processing_anatomy", "unavailable"]
    detected: bool
    mask_url: str | None = None
    overlay_url: str | None = None
    region_count: int | None = None
    confidence: float | None = None
    centroids: list[tuple[float, float]] = Field(default_factory=list)
    boundaries: list[list[tuple[float, float]]] = Field(default_factory=list)
    note: str


class SegmentResponse(BaseModel):
    analysis_id: str
    eye_side: str
    unet_configured: bool
    engine: str
    combined_overlay_url: str | None = None
    structures: list[DetectedStructure]


class ExplainResponse(BaseModel):
    analysis_id: str
    eye_side: str
    configured: bool
    available: bool
    is_lesion_mask: bool = False
    disclaimer: str
    heatmap_url: str | None = None
    overlay_url: str | None = None
    highlighted_regions: list[dict[str, float | str]] = Field(default_factory=list)


class ParticleResponse(BaseModel):
    analysis_id: str
    eye_side: str
    illustrative_notice: str
    has_clinical_masks: bool
    detected_in_scan: dict[str, bool]
    centroids: dict[str, tuple[float, float]]
    particle_count: int
    points: list[list[float]]  # [x, y, z, r, g, b, featureTag]


class SimulinkStageMetric(BaseModel):
    stage: str
    ai_latency_s: float
    conventional_latency_s: float


class TelemedicineResponse(BaseModel):
    analysis_id: str
    is_simulation: bool = True
    simulation_source: str
    referral_id: str | None = None
    referral_status: str
    specialist_review_status: Literal["pending", "reviewed"]
    reviewer_name: str | None = None
    review_notes: str | None = None
    reviewed_at: str | None = None
    total_pipeline_delay_s: float
    throughput_per_hour: int
    network_latency_ms: int
    stages: list[SimulinkStageMetric]


class EyeBundle(BaseModel):
    eye_side: str
    original_url: str
    enhanced_url: str | None = None
    green_channel_url: str | None = None
    fundus_mask_url: str | None = None
    quality: QualityAssessmentResponse | None = None
    classification: ClassifyResponse | None = None
    segmentation: SegmentResponse | None = None
    explainability: ExplainResponse | None = None


class FullAnalysisResponse(BaseModel):
    analysis_id: str
    patient_name: str | None = None
    created_at: str
    prototype_notice: str
    capabilities: dict[str, object]
    eyes: dict[str, EyeBundle]
    telemedicine: TelemedicineResponse | None = None
