"""Simulink telemedicine pipeline simulation & real persisted referral/review state."""

from __future__ import annotations

from datetime import datetime, timezone
import secrets

from .matlab_bridge import get_matlab_engine


def run_telemedicine_simulation(
    analysis_id: str,
    network_mbps: float = 25.0,
    existing_state: dict[str, object] | None = None,
) -> dict[str, object]:
    """Execute MATLAB/Simulink model if connected, else run Python discrete-event workflow."""
    state = dict(existing_state or {})
    eng = get_matlab_engine()

    sim_source = "python_discrete_event_adapter"
    acq, qa, clahe, cnn, unet, ref, rev = 0.12, 0.18, 0.24, 0.42, 0.65, round(max(0.05, 1.8 / max(1.0, network_mbps)), 3), 24.5
    throughput_hr = 48

    if eng is not None:
        try:
            res = eng.retinax_telemedicine_sim("ai", float(network_mbps))
            sim_source = str(res["source"])
            acq = float(res["acqDelay"])
            qa = float(res["qaDelay"])
            clahe = float(res["claheDelay"])
            cnn = float(res["cnnDelay"])
            unet = float(res["unetDelay"])
            ref = float(res["referralDelay"])
            rev = float(res["reviewDelay"])
            throughput_hr = int(res["throughputHr"])
        except Exception:
            sim_source = "python_discrete_event_adapter"

    conv_acq, conv_qa, conv_clahe, conv_cnn, conv_unet, conv_ref, conv_rev = 0.15, 3.2, 1.9, 0.0, 16.5, 14.0, 420.0

    stages = [
        {"stage": "Patient image acquisition", "ai_latency_s": acq, "conventional_latency_s": conv_acq},
        {"stage": "Image quality assessment", "ai_latency_s": qa, "conventional_latency_s": conv_qa},
        {"stage": "CLAHE enhancement", "ai_latency_s": clahe, "conventional_latency_s": conv_clahe},
        {"stage": "CNN classification", "ai_latency_s": cnn, "conventional_latency_s": conv_cnn},
        {"stage": "U-Net lesion segmentation", "ai_latency_s": unet, "conventional_latency_s": conv_unet},
        {"stage": "Specialist referral routing", "ai_latency_s": ref, "conventional_latency_s": conv_ref},
        {"stage": "Clinical review target", "ai_latency_s": rev, "conventional_latency_s": conv_rev},
    ]

    total_ai = round(sum(s["ai_latency_s"] for s in stages), 2)
    specialist_status = "reviewed" if state.get("specialist_review_status") == "reviewed" else "pending"

    return {
        "analysis_id": analysis_id,
        "is_simulation": True,
        "simulation_source": sim_source,
        "referral_id": state.get("referral_id"),
        "referral_status": str(state.get("referral_status") or "not_submitted"),
        "specialist_review_status": specialist_status,
        "reviewer_name": state.get("reviewer_name") if specialist_status == "reviewed" else None,
        "review_notes": state.get("review_notes") if specialist_status == "reviewed" else None,
        "reviewed_at": state.get("reviewed_at") if specialist_status == "reviewed" else None,
        "total_pipeline_delay_s": total_ai,
        "throughput_per_hour": throughput_hr,
        "network_latency_ms": round(max(12.0, 450.0 / max(1.0, network_mbps))),
        "stages": stages,
    }


def record_referral(
    analysis_id: str,
    facility: str,
    notes: str | None,
    existing_state: dict[str, object] | None = None,
) -> dict[str, object]:
    """Persist a telehealth referral request for specialist review without claiming review already occurred."""
    state = dict(existing_state or {})
    state["referral_id"] = state.get("referral_id") or ("REF-" + secrets.token_hex(4).upper())
    state["referral_status"] = f"Routed to {facility}"
    if notes:
        state["referral_notes"] = notes
    state.setdefault("specialist_review_status", "pending")
    return run_telemedicine_simulation(analysis_id, existing_state=state)


def record_specialist_review(
    analysis_id: str,
    reviewer_name: str,
    notes: str,
    existing_state: dict[str, object] | None = None,
) -> dict[str, object]:
    """Record an authentic clinician verification event with timestamp."""
    state = dict(existing_state or {})
    state["specialist_review_status"] = "reviewed"
    state["reviewer_name"] = reviewer_name.strip()
    state["review_notes"] = notes.strip()
    state["reviewed_at"] = datetime.now(timezone.utc).isoformat()
    state.setdefault("referral_status", "Specialist verification completed")
    return run_telemedicine_simulation(analysis_id, existing_state=state)
