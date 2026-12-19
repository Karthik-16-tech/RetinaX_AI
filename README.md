# RetinaX AI — Explainable Retinal Screening & Clinical Intelligence Platform

**Live Website:** https://retina-x-ai.vercel.app/

> **Clinical Decision-Support Prototype:** RetinaX AI is an explainable AI and 3D retinal visualization prototype for diabetic retinopathy triage, fundus image quality inspection, and telemedicine routing. It supports—rather than replaces—qualified ophthalmological diagnosis.

RetinaX AI combines a **React + TypeScript + Three.js / WebGL2** interactive frontend with a modular **FastAPI** medical imaging backend supporting **MATLAB / Python image processing**, **CLAHE contrast enhancement**, **PyTorch ICDR 0–4 CNN classification**, **U-Net retinal structure & lesion segmentation**, **Grad-CAM explainability**, **Simulink telemedicine workflow simulation**, and a **patient-specific 3D particle AI Studio**.

---

## Visual Tour

### 1. Landing Experience & Patient Screening Intake
<p align="center">
  <img src="src/assests/image.png" alt="RetinaX AI Landing Page with 3D Iris Particle Visualization" width="100%" />
</p>

| Patient Intake (Step 1 of 3) | Fundus Image Upload (Step 3 of 3) |
| :---: | :---: |
| ![RetinaX Screening Intake Step 1](src/assests/image%20copy.png) | ![RetinaX Fundus Upload Step 3](src/assests/image%20copy%202.png) |

---

### 2. Screening Dashboard
Displays patient retinal scans (`OD` / `OS`), screening metadata, quality assessment status, and quick links into **Retinal Analysis**, **Clinical Intelligence Report**, **AI Studio**, and **District Consultation**.

![RetinaX Workspace Dashboard](src/assests/image%20copy%203.png)

---

### 3. Interactive 3D Particle AI Studio
Starts on the complete 3D eye particle model (`Full eye`), expands ocular layers (`Expand eye`), and morphs into a curved 3D reconstruction sampled directly from the patient's retinal photograph with synchronized structure isolation and voice guidance.

| Full 3D Eye Model & Uploaded Scans | Patient Retina Reconstruction — Exudates Isolation |
| :---: | :---: |
| ![AI Studio Full 3D Eye Entry View](src/assests/image%20copy%204.png) | ![AI Studio 3D Particle Retina Isolating Exudates](src/assests/image%20copy%205.png) |

---

### 4. Retinal Analysis — Vision Lab
Interactive 3D retinal bowl comparing **Original fundus**, **CLAHE enhanced**, **Vessel segmentation**, and multi-layer retinal structure inspection (`Optic disc`, `Blood vessels`, `Microaneurysms`, `Exudates`, `Hemorrhages`, `Neovascularization`).

![Retinal Analysis 3D Vessel Segmentation](src/assests/image%20copy%206.png)

---

### 5. Clinical Intelligence — ICDR Classification & Grad-CAM Explainability
Side-by-side comparison of the original photograph and Grad-CAM evidence with adjustable opacity, ICDR 0–4 staging, calibrated confidence display, clinician verification workflow, and validation targets.

![Clinical Intelligence Classification and Grad-CAM](src/assests/image%20copy%207.png)

![Clinical Intelligence Validation Targets and Feature Checklist](src/assests/image%20copy%208.png)

---

### 6. District Intelligence — Simulink Telemedicine & 3D Specialist Network
Interactive 3D global hub view with nearby treatment facilities and zoomed-in 3D urban medical campus terrain for specialist referral routing and Simulink pipeline latency comparison.

| 3D World Globe & Nearby Treatment Centres | District Hub A — 3D Specialist Consultant Terrain |
| :---: | :---: |
| ![District Intelligence 3D Globe](src/assests/image%20copy%209.png) | ![District Hub A 3D Specialist Consultant Room](src/assests/image%20copy%2010.png) |

---

## System Architecture

```mermaid
flowchart LR
    UI["React + Three.js Frontend\n(Screening · Dashboard · Analysis · Report · Studio · Consultation)"]
    API["FastAPI Backend (/api/retina/* & /api/telemedicine/*)"]
    QA["Retinal Image QA & CLAHE\n(MATLAB IPT / OpenCV / NumPy + Pillow)"]
    DL["PyTorch Models\n(ICDR 0-4 CNN · U-Net · Grad-CAM)"]
    SIM["Simulink Telemedicine Adapter\n(MATLAB Simulink / Python Queue Model)"]
    DB[("SQLite + Scoped Media Storage\n(Per-Analysis Token Auth)")]

    UI -->|"JWT X-Analysis-Token"| API
    API --> QA
    API --> DL
    API --> SIM
    API --> DB
```

---

## Backend & Medical AI Tech Stack Explained

### 1. MATLAB / Python Image Processing (`backend/app/services/image_processing.py` & `matlab/retinax_image_processing.m`)
- **Primary & Fallback Runtime:** Runs MATLAB Image Processing Toolbox via MATLAB Engine for Python when a licensed MATLAB installation is connected, automatically falls back to OpenCV (`cv2`), and always runs cleanly on Python `NumPy + Pillow` without external C++/GPU dependencies.
- **Pipeline Steps:**
  1. **Fundus FOV & Background Removal:** Uses border flood-filling + warm fundus chroma filtering to strip black camera bezels and white circular scanner frames without removing interior lesions or overexposed optic disc centers.
  2. **Green-Channel & Illumination Normalization:** Isolates the green color channel (highest hemoglobin/retinal vessel absorption contrast), applies Gaussian denoising, and estimates slow illumination gradients for shading correction.
  3. **Retinal Image Quality Assessment (QA):** Evaluates 7 objective clinical metrics—fundus signature match, Laplacian variance sharpness, brightness & RMS contrast, visible retinal FOV percentage, over/underexposure clipping, spatial resolution, and neutral glare artifacts—before classifying uploads as **Clear**, **Minor clarity or contrast issues**, or **Limited retinal visibility**.
  4. **Data Immutability:** Original uploads (`original_upload.*`, `original.png`) are stored separately from processed images and masks and are never overwritten.

### 2. CLAHE Enhancement (`_apply_clahe_channel` / `adapthisteq`)
- Applies **Contrast Limited Adaptive Histogram Equalization** across `8×8` local tiles on the luminance channel with bilinear CDF interpolation and a contrast clip limit (`clip_frac = 0.025`).
- Sharpens capillary networks, microaneurysms, and pale exudates cleanly while blending luminance (`0.34 * L + 0.66 * L_clahe`) to preserve true retinal hue and avoid artificial ringing or fabricated lesion textures.

### 3. Deep Learning — CNN & U-Net (`cnn_service.py` & `unet_service.py`)
- **CNN Classifier (`RetinaXCNN`):** PyTorch convolutional classifier supporting the 5-stage **ICDR 0–4 Diabetic Retinopathy** scale (*No apparent DR*, *Mild*, *Moderate*, *Severe*, *Proliferative DR*), returning calibrated confidence, referable status (`ICDR 2+`), and quality warnings.
- **U-Net Segmentation (`RetinaUNet`):** Pixel-level segmentation across 6 structures—**Optic disc**, **Blood vessels**, **Microaneurysms**, **Exudates**, **Hemorrhages**, and **Neovascularization**—computing binary masks, transparent RGBA PNG overlays, connected-component lesion counts, bounding coordinates, and segmentation confidence.
- **Strict Clinical Honesty:** When trained checkpoints (`RETINAX_CNN_WEIGHTS`, `RETINAX_UNET_WEIGHTS`) are absent, RetinaX explicitly reports `"Classification model not configured."` and keeps lesion segmentation unavailable rather than fabricating random predictions. Deterministic classical image processing is used strictly for anatomical **Optic disc** and **Blood vessels** extraction.

### 4. Grad-CAM Explainability (`gradcam_service.py`)
- Attaches PyTorch forward activation and backward gradient hooks to the final CNN convolutional block to generate **Gradient-weighted Class Activation Maps (Grad-CAM)** showing which retinal regions drove the classifier prediction.
- Delivered alongside the original fundus image with an interactive opacity slider on the **Clinical Intelligence** page and explicitly marked as model attention—never presented as confirmed U-Net lesion boundaries.

### 5. Simulink Telemedicine Model (`simulink_service.py` & `matlab/retinax_telemedicine_sim.m`)
- Models the 7-stage telemedicine throughput chain: **Patient Acquisition → Quality Assessment → CLAHE Enhancement → CNN Classification → U-Net Segmentation → Specialist Referral Routing → Clinical Review**.
- Invokes MATLAB Simulink (`retinax_telemedicine.slx`) when licensed (`source: "simulink_model"`), or runs a deterministic Python discrete-event queue model (`source: "python_discrete_event_adapter"`).
- Simulation throughput/delay telemetry is kept strictly separate from live SQLite records (`/api/telemedicine/referral` and `/api/telemedicine/review/{id}`), so specialist verification only marks `"reviewed"` when a clinician actually submits a review.

---

## Key Capabilities

- **Retinal Image Quality Assessment (`§2`):** Immediate glassmorphism quality check evaluating fundus signature, optical sharpness (Laplacian variance), brightness & RMS contrast, visible retinal FOV, over/underexposure clipping, spatial resolution, and glare/obstruction artifacts, with `"Continue Analysis"`, `"Enhance & Analyze"`, and `"Preview enhanced"` actions.
- **MATLAB & Python Processing (`§3–§4`):** Uses MATLAB Image Processing Toolbox via MATLAB Engine (`matlab/retinax_image_processing.m`) when licensed & connected, with OpenCV and a primary pure NumPy + Pillow runtime performing background flood-fill removal, green-channel isolation, denoising, illumination normalization, and tile-interpolated CLAHE without modifying original uploads.
- **Honest AI Model Integration (`§5–§7`):** PyTorch CNN (`ICDR 0–4`), U-Net (`6 retinal structures`), and Gradient-weighted Class Activation Mapping (`Grad-CAM`) run whenever trained weights are configured (`RETINAX_CNN_WEIGHTS`, `RETINAX_UNET_WEIGHTS`). If weights are absent, RetinaX reports `"Classification model not configured."` and `"Not detected / U-Net lesion segmentation weights not configured"` rather than synthesizing predictions.
- **Patient-Specific 3D Particle AI Studio (`§8`):** GPU shaders morph flat fundus pixels into a curved 3D retina bowl (`Illustrative 3D reconstruction · Not measured retinal depth`), isolating **Optic disc** (yellowish-white), **Blood vessels** (black on light silver), **Microaneurysms** (deep-red + 3D capillary bulge), **Exudates** (golden-yellow), **Hemorrhages** (dark maroon), and **Neovascularization** (violet above black vessels).
- **Simulink Telemedicine & Referral Persistence (`§9`):** Executes `matlab/retinax_telemedicine_sim.m` / Simulink when available (or Python discrete-event queue simulation otherwise), clearly separating simulation telemetry from real persisted specialist referrals and clinical verification timestamps.

---

## Backend API Endpoints

| Endpoint | Method | Purpose |
| :--- | :---: | :--- |
| `/api/health` | `GET` | Inspect runtime engines (Python, OpenCV, PyTorch, MATLAB/Simulink) |
| `/api/retina/upload` | `POST` | Validate JPEG/PNG bytes, issue scoped analysis token & run QA |
| `/api/retina/quality-check` | `POST` | Re-evaluate image sharpness, contrast, exposure & FOV visibility |
| `/api/retina/enhance` | `POST` | Apply CLAHE enhancement, extract green/disc/vessel layers & recheck QA |
| `/api/retina/classify` | `POST` | Run ICDR 0–4 CNN inference (if configured weights exist) |
| `/api/retina/segment` | `POST` | Generate U-Net lesion masks/contours & classical anatomy masks |
| `/api/retina/explain` | `POST` | Generate Grad-CAM attention heatmap & overlay |
| `/api/retina/analysis/{id}` | `GET` | Unified session bundle shared across all workspace pages |
| `/api/retina/particles/{id}` | `GET` | Sampled RGB 3D particle coordinates & feature tags for AI Studio |
| `/api/retina/media/{id}/{eye}/{kind}` | `GET` | Token-protected image & mask delivery (`Cache-Control: no-store`) |
| `/api/telemedicine/referral` | `POST` | Persist specialist telehealth referral for an analysis ID |
| `/api/telemedicine/review/{id}` | `POST` | Persist clinician verification record & review notes |
| `/api/telemedicine/status/{id}` | `GET` | Retrieve Simulink/Python workflow metrics & real review state |

---

## Local Setup & Running

### 1. Frontend (React + Vite)
```bash
npm ci
npm run dev
# Opens http://localhost:5173 (proxies /api -> http://127.0.0.1:8000)
```

Production build:
```bash
npm run build
```

### 2. FastAPI Medical AI Backend
```bash
pip install -r backend/requirements.txt
# Optional model checkpoints / MATLAB configuration: copy backend/.env.example to backend/.env
uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

If the FastAPI backend is offline, the RetinaX frontend gracefully runs client-side quality assessment & CLAHE previews in memory without breaking navigation or UI flows.

---

## Project Structure

```text
retinax-ai/
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI router & security middleware
│   │   ├── config.py                # Environment settings & runtime probe
│   │   ├── database.py              # SQLAlchemy SQLite analysis storage
│   │   ├── security.py              # Scoped JWT tokens & magic-byte validation
│   │   ├── schemas.py               # Strict Pydantic request/response models
│   │   └── services/
│   │       ├── image_processing.py  # QA, FOV removal, CLAHE & classical vessels
│   │       ├── cnn_service.py       # PyTorch ICDR 0–4 CNN inference
│   │       ├── unet_service.py      # PyTorch U-Net lesion segmentation
│   │       ├── gradcam_service.py   # Grad-CAM explainability generator
│   │       ├── particle_service.py  # AI Studio 3D particle point cloud API
│   │       ├── simulink_service.py  # Simulink adapter & referral persistence
│   │       └── matlab_bridge.py     # Lazy MATLAB Engine for Python bridge
│   ├── requirements.txt
│   └── .env.example
├── matlab/
│   ├── retinax_image_processing.m   # MATLAB IPT CLAHE & fundus QA script
│   └── retinax_telemedicine_sim.m   # Simulink telemedicine workflow runner
├── src/
│   ├── api/retinaApi.ts             # Unified frontend API client + offline QA
│   ├── components/                  # QualityAssessmentModal, ParticleRetina, ScreeningDialog
│   ├── shaders/                     # GLSL vertex/fragment shaders for 3D particles
│   ├── AIStudio.tsx                 # Interactive voice + 3D particle retina studio
│   ├── Analysis.tsx                 # Retinal Analysis 3D vision lab
│   ├── ClinicalReport.tsx           # Clinical Intelligence & Grad-CAM page
│   ├── Consultation.tsx             # District Intelligence 3D Globe & Terrain hub
│   └── Workspace.tsx                # Shared session coordinator & Dashboard
└── vite.config.ts
```

---

## Disclaimer

RetinaX AI is a research and clinical decision-support prototype. Do not use uncalibrated or unvalidated outputs for standalone medical diagnosis or treatment decisions.
