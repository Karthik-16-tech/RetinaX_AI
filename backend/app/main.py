"""FastAPI entry point exposing RetinaX Medical AI processing, analysis, and telemedicine APIs."""

from __future__ import annotations

import json
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from PIL import Image
import numpy as np
from sqlalchemy.orm import Session

from .config import get_runtime_capabilities, settings
from .database import AnalysisRecord, get_db, init_db
from .schemas import (
    ClassifyResponse,
    EnhanceResponse,
    ExplainResponse,
    FullAnalysisResponse,
    ParticleResponse,
    QualityAssessmentResponse,
    SegmentResponse,
    TelemedicineResponse,
    UploadResponse,
)
from .security import (
    create_analysis_token,
    validate_image_upload,
    validate_safe_id,
    verify_analysis_access,
)
from .services.cnn_service import classify_retina
from .services.gradcam_service import generate_gradcam
from .services.image_processing import evaluate_quality, process_retinal_image
from .services.matlab_bridge import get_matlab_status
from .services.particle_service import build_particle_payload
from .services.simulink_service import (
    record_referral,
    record_specialist_review,
    run_telemedicine_simulation,
)
from .services.unet_service import segment_retinal_structures


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="RetinaX AI Medical API",
    version="1.0.0",
    description="Clinical decision-support prototype API for retinal image QA, CLAHE, CNN, U-Net, Grad-CAM, and Simulink telemedicine.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def privacy_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, private"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response


def _load_authorized_record(
    analysis_id: str,
    db: Session,
    authorization: str | None,
    x_analysis_token: str | None,
    token_query: str | None = None,
) -> AnalysisRecord:
    validate_safe_id(analysis_id)
    rec = db.get(AnalysisRecord, analysis_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    verify_analysis_access(
        analysis_id=analysis_id,
        stored_token_hash=rec.access_token_hash,
        authorization=authorization,
        x_analysis_token=x_analysis_token,
        token_query=token_query,
    )
    return rec


def _eye_dir(analysis_id: str, eye_side: str) -> Path:
    if eye_side not in ("right", "left"):
        raise HTTPException(status_code=400, detail="eye_side must be 'right' or 'left'.")
    return Path(settings.storage_dir).resolve() / analysis_id / eye_side


def _token_from_headers(
    authorization: str | None,
    x_analysis_token: str | None,
    token_query: str | None = None,
) -> str:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    if x_analysis_token:
        return x_analysis_token.strip()
    if token_query:
        return token_query.strip()
    return ""


class AnalysisSideRequest(BaseModel):
    analysis_id: str
    eye_side: str = "right"


class ReferralRequest(BaseModel):
    analysis_id: str
    facility: str = "Miyun Central Referral"
    notes: str | None = None
    network_mbps: float = 25.0


class SpecialistReviewRequest(BaseModel):
    reviewer_name: str
    notes: str = "Verified in RetinaX Clinical Intelligence"


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "prototype_notice": "Clinical decision-support prototype; not an independently validated diagnostic system.",
        "capabilities": get_runtime_capabilities(),
        "matlab": get_matlab_status(),
    }


@app.post("/api/retina/upload", response_model=UploadResponse)
async def upload_retinal_image(
    file: UploadFile = File(...),
    eye_side: str = Form("right"),
    analysis_id: str | None = Form(None),
    patient_name: str | None = Form(None),
    consent: str = Form("true"),
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    if consent.lower() not in ("true", "1", "yes", "on"):
        raise HTTPException(status_code=400, detail="Informed screening consent is required.")
    if eye_side not in ("right", "left"):
        raise HTTPException(status_code=400, detail="eye_side must be 'right' or 'left'.")

    raw = await file.read()
    ext = validate_image_upload(raw, file.filename)

    if analysis_id:
        rec = _load_authorized_record(analysis_id, db, authorization, x_analysis_token)
        token = _token_from_headers(authorization, x_analysis_token)
    else:
        analysis_id = "RX-" + secrets.token_hex(8)
        token, token_hash = create_analysis_token(analysis_id)
        rec = AnalysisRecord(
            id=analysis_id,
            access_token_hash=token_hash,
            patient_ref=(patient_name or "").strip()[:120] or None,
            intake_json=json.dumps({"patient_name": (patient_name or "").strip()}),
            eyes_json="{}",
            telemedicine_json="{}",
        )
        db.add(rec)

    eye_dir = _eye_dir(analysis_id, eye_side)
    eye_dir.mkdir(parents=True, exist_ok=True)
    orig_raw_path = eye_dir / f"original_upload.{ext}"
    orig_raw_path.write_bytes(raw)
    # Also store canonical lossless PNG copy while leaving original_upload intact
    with Image.open(orig_raw_path) as im:
        rgb_img = im.convert("RGB")
        rgb_img.save(eye_dir / "original.png")
        rgb_arr = np.array(rgb_img)

    qa = evaluate_quality(rgb_arr, "python_numpy_pillow")
    qa_resp = QualityAssessmentResponse(analysis_id=analysis_id, eye_side=eye_side, **qa)

    eyes_data = json.loads(rec.eyes_json or "{}")
    eyes_data[eye_side] = {
        "eye_side": eye_side,
        "original_url": f"/api/retina/media/{analysis_id}/{eye_side}/original?token={token}",
        "quality": qa_resp.model_dump(),
    }
    rec.eyes_json = json.dumps(eyes_data)
    db.commit()

    return UploadResponse(
        analysis_id=analysis_id,
        access_token=token,
        eye_side=eye_side,
        available_sides=list(eyes_data.keys()),
        original_url=eyes_data[eye_side]["original_url"],
        quality=qa_resp,
    )


@app.post("/api/retina/quality-check", response_model=QualityAssessmentResponse)
def quality_check(
    req: AnalysisSideRequest,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(req.analysis_id, db, authorization, x_analysis_token)
    eye_dir = _eye_dir(req.analysis_id, req.eye_side)
    orig_path = eye_dir / "original.png"
    if not orig_path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded retinal image not found.")
    with Image.open(orig_path) as im:
        rgb = np.array(im.convert("RGB"))
    token = _token_from_headers(authorization, x_analysis_token)
    enh_file = eye_dir / "enhanced.png"
    enh_url = (
        f"/api/retina/media/{req.analysis_id}/{req.eye_side}/enhanced?token={token}"
        if enh_file.is_file()
        else None
    )
    qa = evaluate_quality(rgb, "python_numpy_pillow", enhanced_url=enh_url)
    qa_resp = QualityAssessmentResponse(analysis_id=req.analysis_id, eye_side=req.eye_side, **qa)
    eyes_data = json.loads(rec.eyes_json or "{}")
    eyes_data.setdefault(req.eye_side, {})["quality"] = qa_resp.model_dump()
    rec.eyes_json = json.dumps(eyes_data)
    db.commit()
    return qa_resp


@app.post("/api/retina/enhance", response_model=EnhanceResponse)
def enhance_retinal_image(
    req: AnalysisSideRequest,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(req.analysis_id, db, authorization, x_analysis_token)
    eye_dir = _eye_dir(req.analysis_id, req.eye_side)
    orig_path = eye_dir / "original.png"
    if not orig_path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded retinal image not found.")

    proc = process_retinal_image(orig_path, eye_dir)
    token = _token_from_headers(authorization, x_analysis_token)
    prefix = f"/api/retina/media/{req.analysis_id}/{req.eye_side}"
    orig_url = f"{prefix}/original?token={token}"
    enh_url = f"{prefix}/enhanced?token={token}"
    green_url = f"{prefix}/green?token={token}"
    fg_url = f"{prefix}/fundus_mask?token={token}"

    qa_after = dict(proc["quality_after"])
    qa_after["enhanced_available"] = True
    qa_after["enhanced_url"] = enh_url
    qa_resp = QualityAssessmentResponse(analysis_id=req.analysis_id, eye_side=req.eye_side, **qa_after)

    eyes_data = json.loads(rec.eyes_json or "{}")
    eye_entry = eyes_data.setdefault(req.eye_side, {})
    eye_entry.update(
        {
            "eye_side": req.eye_side,
            "original_url": orig_url,
            "enhanced_url": enh_url,
            "green_channel_url": green_url,
            "fundus_mask_url": fg_url,
            "quality": qa_resp.model_dump(),
        }
    )
    rec.eyes_json = json.dumps(eyes_data)
    db.commit()

    return EnhanceResponse(
        analysis_id=req.analysis_id,
        eye_side=req.eye_side,
        engine=str(proc["engine"]),
        original_url=orig_url,
        enhanced_url=enh_url,
        green_channel_url=green_url,
        fundus_mask_url=fg_url,
        reassessed_quality=qa_resp,
    )


@app.post("/api/retina/classify", response_model=ClassifyResponse)
def classify_retinal_image(
    req: AnalysisSideRequest,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(req.analysis_id, db, authorization, x_analysis_token)
    eye_dir = _eye_dir(req.analysis_id, req.eye_side)
    img_path = eye_dir / "enhanced.png"
    if not img_path.is_file():
        img_path = eye_dir / "original.png"
    if not img_path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded retinal image not found.")

    eyes_data = json.loads(rec.eyes_json or "{}")
    qa = eyes_data.get(req.eye_side, {}).get("quality") or {}
    cls_res = classify_retina(
        img_path,
        quality_issues=list(qa.get("issues") or []),
        quality_status=str(qa.get("status") or "minor_issues"),
    )
    resp = ClassifyResponse(analysis_id=req.analysis_id, eye_side=req.eye_side, **cls_res)
    eyes_data.setdefault(req.eye_side, {})["classification"] = resp.model_dump()
    rec.eyes_json = json.dumps(eyes_data)
    db.commit()
    return resp


@app.post("/api/retina/segment", response_model=SegmentResponse)
def segment_retinal_image(
    req: AnalysisSideRequest,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(req.analysis_id, db, authorization, x_analysis_token)
    eye_dir = _eye_dir(req.analysis_id, req.eye_side)
    if not (eye_dir / "enhanced.png").is_file() and (eye_dir / "original.png").is_file():
        process_retinal_image(eye_dir / "original.png", eye_dir)
    if not (eye_dir / "original.png").is_file():
        raise HTTPException(status_code=404, detail="Uploaded retinal image not found.")

    token = _token_from_headers(authorization, x_analysis_token)
    seg = segment_retinal_structures(req.analysis_id, req.eye_side, eye_dir, token)
    resp = SegmentResponse(analysis_id=req.analysis_id, eye_side=req.eye_side, **seg)

    eyes_data = json.loads(rec.eyes_json or "{}")
    eyes_data.setdefault(req.eye_side, {})["segmentation"] = resp.model_dump()
    rec.eyes_json = json.dumps(eyes_data)
    db.commit()
    return resp


@app.post("/api/retina/explain", response_model=ExplainResponse)
def explain_retinal_image(
    req: AnalysisSideRequest,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(req.analysis_id, db, authorization, x_analysis_token)
    eye_dir = _eye_dir(req.analysis_id, req.eye_side)
    img_path = eye_dir / "enhanced.png"
    if not img_path.is_file():
        img_path = eye_dir / "original.png"
    if not img_path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded retinal image not found.")

    token = _token_from_headers(authorization, x_analysis_token)
    cam = generate_gradcam(req.analysis_id, req.eye_side, img_path, eye_dir, token)
    resp = ExplainResponse(analysis_id=req.analysis_id, eye_side=req.eye_side, **cam)

    eyes_data = json.loads(rec.eyes_json or "{}")
    eyes_data.setdefault(req.eye_side, {})["explainability"] = resp.model_dump()
    rec.eyes_json = json.dumps(eyes_data)
    db.commit()
    return resp


@app.get("/api/retina/analysis/{analysis_id}", response_model=FullAnalysisResponse)
def get_analysis_bundle(
    analysis_id: str,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(analysis_id, db, authorization, x_analysis_token)
    eyes_data = json.loads(rec.eyes_json or "{}")
    tele_state = json.loads(rec.telemedicine_json or "{}")
    tele = run_telemedicine_simulation(analysis_id, existing_state=tele_state)

    return FullAnalysisResponse(
        analysis_id=rec.id,
        patient_name=rec.patient_ref,
        created_at=rec.created_at,
        prototype_notice="RetinaX AI is a clinical decision-support prototype, not an independently validated diagnostic system.",
        capabilities=get_runtime_capabilities(),
        eyes=eyes_data,
        telemedicine=TelemedicineResponse(**tele),
    )


@app.get("/api/retina/particles/{analysis_id}", response_model=ParticleResponse)
def get_particles(
    analysis_id: str,
    eye_side: str = Query("right"),
    grid: int = Query(88, ge=48, le=160),
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(analysis_id, db, authorization, x_analysis_token)
    eye_dir = _eye_dir(analysis_id, eye_side)
    if not (eye_dir / "original.png").is_file():
        raise HTTPException(status_code=404, detail="Uploaded retinal image not found.")
    eyes_data = json.loads(rec.eyes_json or "{}")
    seg = eyes_data.get(eye_side, {}).get("segmentation") or {}
    unet_cfg = bool(seg.get("unet_configured", False))
    payload = build_particle_payload(analysis_id, eye_side, eye_dir, unet_cfg, grid=grid)
    return ParticleResponse(**payload)


@app.get("/api/retina/media/{analysis_id}/{eye_side}/{kind}")
def get_media(
    analysis_id: str,
    eye_side: str,
    kind: str,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    token: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    _load_authorized_record(analysis_id, db, authorization, x_analysis_token, token)
    eye_dir = _eye_dir(analysis_id, eye_side)
    allowed_files = {
        "original": "original.png",
        "enhanced": "enhanced.png",
        "green": "green.png",
        "fundus_mask": "fundus_mask.png",
        "vessel_mask": "vessel_mask.png",
        "optic_disc_mask": "optic_disc_mask.png",
        "unet_overlay": "unet_overlay.png",
        "gradcam_heatmap": "gradcam_heatmap.png",
        "gradcam_overlay": "gradcam_overlay.png",
        "optic_disc_overlay": "optic_disc_overlay.png",
        "blood_vessels_overlay": "blood_vessels_overlay.png",
        "microaneurysms_mask": "microaneurysms_mask.png",
        "microaneurysms_overlay": "microaneurysms_overlay.png",
        "exudates_mask": "exudates_mask.png",
        "exudates_overlay": "exudates_overlay.png",
        "hemorrhages_mask": "hemorrhages_mask.png",
        "hemorrhages_overlay": "hemorrhages_overlay.png",
        "neovascularization_mask": "neovascularization_mask.png",
        "neovascularization_overlay": "neovascularization_overlay.png",
    }
    filename = allowed_files.get(kind)
    if not filename:
        raise HTTPException(status_code=404, detail="Unknown media asset kind.")
    target = (eye_dir / filename).resolve()
    if not target.is_file() or eye_dir.resolve() not in target.parents:
        raise HTTPException(status_code=404, detail="Media asset not generated.")
    return FileResponse(target, media_type="image/png")


@app.post("/api/telemedicine/referral", response_model=TelemedicineResponse)
def create_referral(
    req: ReferralRequest,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(req.analysis_id, db, authorization, x_analysis_token)
    existing = json.loads(rec.telemedicine_json or "{}")
    updated = record_referral(req.analysis_id, req.facility, req.notes, existing_state=existing)
    rec.telemedicine_json = json.dumps(updated)
    db.commit()
    return TelemedicineResponse(**updated)


@app.post("/api/telemedicine/review/{analysis_id}", response_model=TelemedicineResponse)
def submit_specialist_review(
    analysis_id: str,
    req: SpecialistReviewRequest,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(analysis_id, db, authorization, x_analysis_token)
    existing = json.loads(rec.telemedicine_json or "{}")
    updated = record_specialist_review(
        analysis_id, req.reviewer_name, req.notes, existing_state=existing
    )
    rec.telemedicine_json = json.dumps(updated)
    db.commit()
    return TelemedicineResponse(**updated)


@app.get("/api/telemedicine/status/{analysis_id}", response_model=TelemedicineResponse)
def get_telemedicine_status(
    analysis_id: str,
    network_mbps: float = Query(25.0, ge=1.0, le=1000.0),
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    rec = _load_authorized_record(analysis_id, db, authorization, x_analysis_token)
    existing = json.loads(rec.telemedicine_json or "{}")
    sim = run_telemedicine_simulation(analysis_id, network_mbps=network_mbps, existing_state=existing)
    return TelemedicineResponse(**sim)
