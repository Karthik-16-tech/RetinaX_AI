import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LocateFixed, Minus, Plus, RotateCcw } from "lucide-react";

export type TreatmentHub = {
  id: string;
  name: string;
  facility: string;
  lat: number;
  lon: number;
  wait: string;
  specialists: number;
  primary?: boolean;
};

export const treatmentHubs: TreatmentHub[] = [
  { id: "hub-a", name: "District Hub A", facility: "Miyun & Central AI Screening Hub", lat: 25.5, lon: 78.2, wait: "0 min", specialists: 8, primary: true },
  { id: "delhi", name: "Delhi Retina Referral", facility: "AIIMS Tele-Ophthalmology Node", lat: 28.6, lon: 77.2, wait: "2 min", specialists: 6 },
  { id: "jaipur", name: "Jaipur Vision Care", facility: "SMS Regional Eye Center", lat: 26.9, lon: 75.8, wait: "4 min", specialists: 4 },
  { id: "mumbai", name: "Mumbai Retinal Institute", facility: "Western Coastal Treatment Hub", lat: 19.1, lon: 72.9, wait: "3 min", specialists: 7 },
  { id: "hyderabad", name: "Hyderabad Eye Hospital", facility: "LVPEI Retina Treatment Centre", lat: 17.4, lon: 78.5, wait: "0 min", specialists: 9 },
  { id: "bengaluru", name: "Bengaluru Retina Clinic", facility: "Narayana Eye Referral Hub", lat: 13.0, lon: 77.6, wait: "2 min", specialists: 5 },
  { id: "chennai", name: "Chennai Sankara Hub", facility: "Sankara Retinal Care Center", lat: 13.1, lon: 80.3, wait: "1 min", specialists: 8 },
  { id: "kolkata", name: "Kolkata East Eye Hub", facility: "Eastern Diabetic Eye Centre", lat: 22.6, lon: 88.4, wait: "5 min", specialists: 4 },
  { id: "lucknow", name: "Lucknow Rural Node", facility: "UP Tele-Retina Clinic", lat: 26.8, lon: 80.9, wait: "3 min", specialists: 3 },
  { id: "patna", name: "Patna Screening Hub", facility: "Bihar Retinal Referral", lat: 25.6, lon: 85.1, wait: "6 min", specialists: 3 },
  { id: "dhaka", name: "Dhaka Vision Link", facility: "National Eye Tele-Hub", lat: 23.8, lon: 90.4, wait: "4 min", specialists: 4 },
  { id: "kathmandu", name: "Kathmandu Eye Center", facility: "Tilganga Retina Care", lat: 27.7, lon: 85.3, wait: "3 min", specialists: 4 },
  { id: "beijing", name: "Miyun Central Referral", facility: "Beijing Miyun Eye Complex", lat: 40.4, lon: 116.8, wait: "0 min", specialists: 8 },
  { id: "shanghai", name: "Shanghai Retina Tower", facility: "East China Eye Referral", lat: 31.2, lon: 121.5, wait: "2 min", specialists: 6 },
  { id: "chengdu", name: "Chengdu West Clinic", facility: "Sichuan Tele-Ophthalmology", lat: 30.6, lon: 104.1, wait: "5 min", specialists: 4 },
  { id: "bangkok", name: "Bangkok Retina Hub", facility: "Rutnin Diabetic Eye Unit", lat: 13.7, lon: 100.5, wait: "2 min", specialists: 5 },
  { id: "singapore", name: "Singapore National Eye", facility: "SNEC Tele-Retina Node", lat: 1.3, lon: 103.8, wait: "1 min", specialists: 7 },
  { id: "dubai", name: "Dubai Retina Center", facility: "Gulf Ophthalmic Hub", lat: 25.2, lon: 55.3, wait: "2 min", specialists: 5 },
  { id: "riyadh", name: "Riyadh Eye Specialist", facility: "KKESH Tele-Screening Node", lat: 24.7, lon: 46.7, wait: "4 min", specialists: 5 },
  { id: "nairobi", name: "Nairobi Rural Clinic", facility: "East Africa Eye Network", lat: -1.3, lon: 36.8, wait: "6 min", specialists: 3 },
  { id: "london", name: "London Moorfields Hub", facility: "UK Diabetic Retinopathy Unit", lat: 51.5, lon: -0.1, wait: "1 min", specialists: 8 },
  { id: "frankfurt", name: "Frankfurt Retina Link", facility: "Central EU Eye Care", lat: 50.1, lon: 8.7, wait: "3 min", specialists: 5 },
  { id: "tokyo", name: "Tokyo Vision Node", facility: "Kanto Retinal Specialist Hub", lat: 35.7, lon: 139.7, wait: "2 min", specialists: 6 },
  { id: "newyork", name: "New York Retina Hub", facility: "Northeast Tele-Eye Center", lat: 40.7, lon: -74.0, wait: "2 min", specialists: 7 },
];

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function defaultUserLocation(): {
  lat: number;
  lon: number;
  label: string;
} {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  if (/Calcutta|Kolkata|India/i.test(tz))
    return { lat: 17.45, lon: 78.48, label: "Your region (India)" };
  if (/Tokyo|Japan/i.test(tz))
    return { lat: 35.68, lon: 139.69, label: "Your region (Tokyo)" };
  if (/London|Europe/i.test(tz))
    return { lat: 51.5, lon: -0.12, label: "Your region (Europe)" };
  if (/America|New_York|Chicago|Los_Angeles/i.test(tz))
    return { lat: 40.71, lon: -74.0, label: "Your region (North America)" };
  if (/Singapore|Bangkok|Shanghai|Hong_Kong/i.test(tz))
    return { lat: 1.35, lon: 103.82, label: "Your region (APAC)" };
  return { lat: 21.15, lon: 79.09, label: "Your region" };
}

// High-detail geographic coastline coordinates (lon, lat) for crisp 3D world rendering
const continents: [number, number][][] = [
  // North America + Central America
  [
    [-168, 65.5], [-164, 68], [-156, 71.2], [-146, 70.1], [-136, 69.3], [-128, 70.8],
    [-118, 73.2], [-104, 73.8], [-94, 74.2], [-82, 72.5], [-77, 68.5], [-66, 63.2],
    [-64, 59], [-55.5, 52.1], [-59.8, 46.8], [-64.5, 44.5], [-67, 45], [-70, 42],
    [-74, 40.5], [-75.5, 35.2], [-80.1, 25.8], [-82.5, 27.9], [-85, 30], [-89.5, 29.1],
    [-94, 29.6], [-97.2, 26], [-96.1, 19.2], [-90.5, 21.2], [-86.8, 21.2], [-88.2, 16],
    [-83.5, 14.5], [-83, 10], [-78.5, 8.8], [-77.5, 7.6], [-82.5, 8.2], [-85.7, 10.9],
    [-92.2, 14.5], [-98, 16], [-105.5, 20.5], [-110, 23.2], [-114, 31], [-117.1, 32.5],
    [-120.5, 34.5], [-122.5, 37.8], [-124.5, 42.8], [-124.7, 48.4], [-130.5, 54.5],
    [-136.5, 58.2], [-145, 60.4], [-151, 59.5], [-157, 56.5], [-163, 55], [-166, 60],
  ],
  // Greenland
  [[-52, 60], [-44, 60], [-36, 65], [-24, 70], [-18, 76], [-22, 82.5], [-46, 83.2], [-66, 80.5], [-71, 76], [-56, 69]],
  // South America
  [
    [-78, 9], [-75.5, 10.8], [-71.5, 12.2], [-67, 10.6], [-62, 10.5], [-58, 6.8],
    [-51.5, 3.8], [-49, 0.2], [-43, -2.5], [-35.2, -5.8], [-34.8, -8.2], [-38.5, -13],
    [-40, -21.5], [-44, -23], [-48.5, -26.5], [-52.2, -32.2], [-57.5, -35], [-62, -40],
    [-65.5, -45.5], [-68.5, -52.5], [-67, -55], [-72, -54], [-75, -48], [-73.5, -41.5],
    [-71.8, -33], [-70.6, -24], [-70.3, -18.5], [-75.5, -14], [-77.5, -11.5], [-81.3, -4.7], [-79.8, -2],
  ],
  // Africa
  [
    [-17.5, 14.7], [-16.5, 21], [-13, 27.6], [-9.5, 32], [-5.8, 35.8], [3, 36.8],
    [10.2, 37.3], [11.5, 33.5], [15, 32.3], [20, 31], [25, 31.6], [32.3, 31.2],
    [34.5, 27.5], [38.5, 20.5], [43.2, 12.6], [49, 11.8], [51.3, 11.9], [48, 5.5],
    [42.5, -1], [40.5, -5.5], [40.6, -11], [38, -17], [34.8, -19.8], [35.5, -24.5],
    [32.5, -26], [28, -33], [22, -34.2], [18.4, -34.4], [15.2, -26], [13.8, -20],
    [12, -15], [13.2, -8.8], [9.4, 0.5], [9.2, 4.1], [4.5, 4.3], [0.5, 5.8],
    [-4, 5.2], [-7.5, 4.4], [-13.5, 8.5], [-16.5, 12],
  ],
  // Madagascar
  [[44, -25.2], [47.2, -25], [50.4, -15.3], [49.3, -12], [46, -15.5], [43.3, -22]],
  // Europe (continental + Iberia + Italy + Balkans + Scandinavia)
  [
    [-9.4, 38.7], [-9.1, 43.3], [-4.5, 43.5], [-1.8, 43.4], [-4.8, 48.4], [-1.5, 49.6],
    [2.3, 51.1], [4.8, 53.1], [8.2, 54.4], [8.5, 57.1], [10.6, 57.7], [12.5, 55.7],
    [10.7, 59.9], [5.3, 60.4], [6.5, 62.5], [11, 65], [15, 68.5], [20, 70.3], [27.5, 71.1],
    [31, 70], [38, 68.5], [42, 66.5], [46, 68], [56, 69], [60, 69.8], [58, 55], [47, 45],
    [40, 44.5], [36, 45.2], [33, 44.5], [30.5, 46.2], [28.5, 43.2], [29, 41.1], [26, 40.2],
    [23.8, 37.9], [22.2, 36.8], [20.2, 39.5], [18.5, 40.2], [16.5, 38], [15.6, 38.1],
    [12.5, 41.8], [13.8, 44.8], [12.5, 44], [9.2, 44.4], [5.4, 43.3], [3.2, 42.4],
    [-0.4, 39.4], [-4.4, 36.7], [-6, 36], [-8.9, 37],
  ],
  // Great Britain & Ireland
  [[-5.6, 50.1], [-3.2, 51.4], [-4.8, 54.8], [-5.8, 58.6], [-2.1, 57.7], [-1.5, 55], [1.7, 52.5], [1.4, 51.1], [-1.4, 50.7]],
  [[-10.2, 51.7], [-9.6, 54.3], [-6.1, 55.2], [-6.2, 53.3], [-7.5, 52.1]],
  // Asia + Arabia + India + Indochina + Siberia
  [
    [26.5, 40.2], [35.9, 36.8], [35.1, 31.8], [34.5, 29.5], [39.2, 21.5], [43.3, 12.7],
    [47.5, 13.8], [54, 17], [59.8, 22.5], [56.3, 26.3], [51.5, 25.3], [48.5, 29.9],
    [52, 27.5], [57, 25.6], [62, 25.2], [67, 24.8], [69, 22.8], [72.6, 21.6], [72.8, 19],
    [74, 15.2], [76.2, 10], [77.5, 8.1], [79.8, 9.3], [80.3, 13.1], [82.2, 16.9],
    [85.8, 19.8], [88.2, 21.8], [91.5, 22.2], [92.3, 20.8], [94.5, 16.2], [97.5, 16.5],
    [98.4, 10], [100.3, 5.5], [103.8, 1.3], [104.5, 4.5], [101.2, 13.4], [104.8, 9.2],
    [109.2, 12.5], [108.2, 16], [106.7, 20.8], [110.3, 20.1], [114.2, 22.3], [118.1, 24.5],
    [121.6, 29.8], [121.9, 31.2], [119.5, 34.5], [122.4, 37.3], [117.7, 39], [121.5, 38.9],
    [124.2, 40], [126.5, 37.5], [129, 35.1], [129.3, 38.5], [131.8, 43.1], [136.5, 45.2],
    [141, 53], [138, 56.5], [150, 59.5], [157, 51], [163, 59.5], [176, 64.5], [170, 68.5],
    [142, 72.5], [115, 73.5], [104, 77.5], [84, 73.5], [70, 72.8], [60, 69.8], [55, 52],
    [47, 45], [40, 43.5], [36, 41.8], [28.9, 41.2],
  ],
  // Sri Lanka
  [[79.8, 9.6], [81.8, 7.6], [81.2, 6.1], [79.8, 7.2]],
  // Taiwan & Philippines
  [[120.2, 22.1], [121.9, 25.1], [121.5, 22.8]],
  [[120.2, 18.4], [122.3, 16], [124.1, 13], [126.2, 8.2], [124, 6.2], [122, 7], [120.2, 14.5]],
  // Japan
  [[130.5, 31.6], [133.5, 33.8], [136.8, 34.7], [140.9, 36.2], [141.6, 41.2], [145.4, 43.4], [141.8, 45.4], [139.8, 40.5], [136.7, 36.8], [132.5, 34.8]],
  // Sumatra, Java, Borneo, Sulawesi
  [[95.3, 5.5], [99.8, 3.2], [104.5, -1.8], [105.9, -5.9], [102.3, -4.1], [97.4, 1.8]],
  [[105.5, -6.2], [114.4, -7.8], [114.2, -8.6], [106.4, -7.3]],
  [[109.1, 1.6], [115.2, 5.9], [118.8, 5.1], [117.5, -3.5], [111.5, -3.2]],
  [[119.2, -5.4], [122.8, -4.1], [125.1, 1.5], [120.5, 0.8], [118.9, -1.8]],
  // New Guinea & Australia & NZ
  [[132.5, -2.5], [141, -2.6], [150.5, -10.4], [145, -8.2], [137.5, -8.3]],
  [
    [114.1, -21.8], [122.2, -17.9], [130.8, -12.4], [136.8, -12.2], [136.1, -15.4],
    [141.8, -14.5], [142.5, -10.7], [146.5, -18.3], [153.5, -28.1], [150, -37.2],
    [144.9, -38.3], [138.5, -35], [132, -32.1], [123.5, -33.9], [115.1, -34.2], [114.6, -28.5],
  ],
  [[172.7, -34.4], [178.5, -37.7], [175.3, -41.4], [166.5, -46.1], [170.5, -43], [174, -39]],
];

// Country & regional outline strokes to enhance world cartographic detail
const borders: [number, number][][] = [
  // India border arc
  [[68.5, 24.1], [70.6, 27.5], [74.6, 32.1], [75.8, 34.4], [78.6, 34.2], [79.1, 31.1], [81.2, 29.8], [84.8, 27.5], [88.2, 27.2], [92.1, 27.7], [96.8, 28.2], [94.8, 24.2], [92.6, 22.8], [88.8, 25.1], [88.1, 21.8]],
  // China / Central Asia lines
  [[74.5, 39.5], [80.2, 42.3], [86.5, 48.8], [97.5, 49.5], [115.5, 49.8], [124.2, 53.2], [134.8, 48.3], [130.8, 42.8]],
  [[78.5, 34.2], [88.5, 27.9], [97.8, 28.1], [101.8, 21.5], [106.8, 22.4]],
  // Middle East / Iran / Arabia
  [[48.5, 30], [45.5, 35.8], [44.2, 39.4], [54, 37.3], [61.2, 35.8], [61.8, 25.4]],
  [[35.1, 31.8], [39.2, 32.2], [46.5, 29.2], [51.2, 24.2], [55.2, 22.8], [52.2, 18.8], [43.5, 16.5]],
  // Africa Saharan & regional grid
  [[9.8, 32.5], [11.5, 24], [15.5, 22.5], [24.2, 20.1], [25.2, 31.4]],
  [[22.2, 21.8], [32.4, 21.9], [36.8, 21.9]],
  [[34.2, 4.5], [41.8, 3.8], [41.2, -1.6]],
  // Europe internal
  [[-1.8, 43.4], [3.2, 42.4]],
  [[2.5, 50.8], [6.1, 49.4], [7.5, 47.6], [6.2, 46.2], [7.5, 43.8]],
  [[7.5, 47.6], [13.5, 47.8], [14.8, 50.9], [14.2, 53.9]],
  [[14.2, 53.9], [22.8, 54.3], [23.8, 50.1], [18.8, 49.3]],
  // Americas internal
  [[-123, 49], [-95, 49], [-84, 46.5], [-75, 45], [-67, 47]],
  [[-117.1, 32.5], [-106.5, 31.7], [-97.2, 26]],
  [[-70, -18], [-67.5, -22], [-62, -20], [-57.8, -25.2], [-53.5, -33.6]],
];

function createEarthTextures() {
  const w = 2048,
    h = 1024;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext("2d")!;

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext("2d")!;

  const ocean = ctx.createLinearGradient(0, 0, 0, h);
  ocean.addColorStop(0, "#1a2d43");
  ocean.addColorStop(0.5, "#233952");
  ocean.addColorStop(1, "#162639");
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, w, h);

  // Smoother ocean roughness vs matte land
  rctx.fillStyle = "#525252";
  rctx.fillRect(0, 0, w, h);

  const toXY = (lon: number, lat: number) => [
    ((lon + 180) / 360) * w,
    ((90 - lat) / 180) * h,
  ];

  // Subtle lat/lon graticule
  ctx.strokeStyle = "rgba(186, 212, 238, 0.08)";
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 15) {
    const [x] = toXY(lon, 0);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const [, y] = toXY(0, lat);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Landmass fills & crisp borders
  const landGrad = ctx.createLinearGradient(0, 0, 0, h);
  landGrad.addColorStop(0, "#8ea0b2");
  landGrad.addColorStop(0.5, "#7c8fa2");
  landGrad.addColorStop(1, "#6b7e91");

  for (const poly of continents) {
    ctx.beginPath();
    rctx.beginPath();
    poly.forEach(([lon, lat], i) => {
      const [x, y] = toXY(lon, lat);
      if (i === 0) {
        ctx.moveTo(x, y);
        rctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
        rctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    rctx.closePath();
    ctx.fillStyle = landGrad;
    ctx.fill();
    rctx.fillStyle = "#e6e6e6";
    rctx.fill();
    ctx.strokeStyle = "rgba(232, 242, 252, 0.62)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Country & regional border details
  ctx.strokeStyle = "rgba(226, 238, 250, 0.34)";
  ctx.lineWidth = 1;
  for (const line of borders) {
    ctx.beginPath();
    line.forEach(([lon, lat], i) => {
      const [x, y] = toXY(lon, lat);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  const map = new T.CanvasTexture(colorCanvas);
  map.colorSpace = T.SRGBColorSpace;
  const roughnessMap = new T.CanvasTexture(roughCanvas);
  return { map, roughnessMap };
}

function latLonToVec3(lat: number, lon: number, radius: number) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new T.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

export default function DistrictGlobe3D({
  onSelectHubA,
  mode,
  userLoc,
  onLocateUser,
  locating,
}: {
  onSelectHubA: (hub?: TreatmentHub) => void;
  mode: "ai" | "conventional";
  userLoc: { lat: number; lon: number; label: string };
  onLocateUser: () => void;
  locating: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const calloutRef = useRef<HTMLButtonElement>(null);
  const userPinRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<{
    zoom: (factor: number) => void;
    focus: (lat: number, lon: number) => void;
    reset: () => void;
  } | null>(null);
  const userRef = useRef(userLoc);
  userRef.current = userLoc;
  const [fallback, setFallback] = useState(false);

  const nearbyHubs = treatmentHubs
    .map((h) => ({
      ...h,
      km: haversineKm(userLoc.lat, userLoc.lon, h.lat, h.lon),
    }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 3);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const context = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
    });
    if (!context) {
      setFallback(true);
      return;
    }

    const renderer = new T.WebGLRenderer({
      canvas,
      context,
      alpha: true,
      antialias: true,
    });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(34, 1, 0.1, 100);
    const R = 2.08;

    // Position camera closer for a large, bold world globe focused on user region / Hub A
    const hubDir = latLonToVec3(userLoc.lat, userLoc.lon, 1).normalize();
    camera.position.copy(hubDir.clone().multiplyScalar(5.2));

    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.2;
    controls.maxDistance = 9.5;
    controls.saveState();

    // Lighting
    scene.add(new T.AmbientLight(0xdbeafe, 1.55));
    const keyLight = new T.DirectionalLight(0xffffff, 1.65);
    keyLight.position.set(5, 6, 7);
    scene.add(keyLight);

    // Main Globe Sphere
    const { map: earthTex, roughnessMap } = createEarthTextures();
    const globeGeo = new T.SphereGeometry(R, 72, 72);
    const globeMat = new T.MeshStandardMaterial({
      map: earthTex,
      roughnessMap,
      roughness: 0.9,
      metalness: 0.08,
    });
    const globe = new T.Mesh(globeGeo, globeMat);
    scene.add(globe);

    // Soft Fresnel atmospheric outer halo
    const atmoGeo = new T.SphereGeometry(R * 1.07, 64, 64);
    const atmoMat = new T.ShaderMaterial({
      transparent: true,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vNorm;
        void main() {
          vNorm = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNorm;
        void main() {
          float intensity = pow(0.66 - dot(vNorm, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(0.35, 0.68, 0.98, clamp(intensity * 0.45, 0.0, 0.35));
        }
      `,
    });
    scene.add(new T.Mesh(atmoGeo, atmoMat));

    // Network nodes & glowing geodesic arcs
    const hubPositions = treatmentHubs.map((h) =>
      latLonToVec3(h.lat, h.lon, R * 1.008),
    );
    const primaryPos = hubPositions[0];

    const dotGeo = new T.SphereGeometry(0.025, 12, 12);
    const dotMat = new T.MeshBasicMaterial({ color: 0x7dd3fc });
    const primaryGeo = new T.SphereGeometry(0.048, 16, 16);
    const primaryMat = new T.MeshBasicMaterial({ color: 0x38bdf8 });

    const pulseRingGeo = new T.RingGeometry(0.06, 0.095, 32);
    const pulseRingMat = new T.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
      side: T.DoubleSide,
    });
    const pulseRing = new T.Mesh(pulseRingGeo, pulseRingMat);
    pulseRing.position.copy(primaryPos);
    pulseRing.lookAt(primaryPos.clone().multiplyScalar(2));
    scene.add(pulseRing);

    // User location emerald beacon & pulse ring
    const userGroup = new T.Group();
    const userGeo = new T.SphereGeometry(0.046, 16, 16);
    const userMat = new T.MeshBasicMaterial({ color: 0x10b981 });
    const userRingGeo = new T.RingGeometry(0.065, 0.105, 32);
    const userRingMat = new T.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.85,
      side: T.DoubleSide,
    });
    const userDot = new T.Mesh(userGeo, userMat);
    const userRing = new T.Mesh(userRingGeo, userRingMat);
    userGroup.add(userDot, userRing);
    scene.add(userGroup);

    const nearbyGroup = new T.Group();
    scene.add(nearbyGroup);
    const nearbyLineMat = new T.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.9,
    });
    const nearbyGeos: T.BufferGeometry[] = [];

    const updateUserGraphics = (lat: number, lon: number) => {
      const uPos = latLonToVec3(lat, lon, R * 1.012);
      userDot.position.copy(uPos);
      userRing.position.copy(uPos);
      userRing.lookAt(uPos.clone().multiplyScalar(2));

      nearbyGeos.forEach((g) => g.dispose());
      nearbyGeos.length = 0;
      nearbyGroup.clear();

      const nearest = treatmentHubs
        .map((h) => ({
          pos: latLonToVec3(h.lat, h.lon, R * 1.01),
          km: haversineKm(lat, lon, h.lat, h.lon),
        }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 3);

      for (const n of nearest) {
        const mid = uPos
          .clone()
          .add(n.pos)
          .multiplyScalar(0.5)
          .normalize()
          .multiplyScalar(R + Math.max(0.08, uPos.distanceTo(n.pos) * 0.25));
        const curve = new T.QuadraticBezierCurve3(uPos, mid, n.pos);
        const geo = new T.BufferGeometry().setFromPoints(curve.getPoints(36));
        nearbyGeos.push(geo);
        nearbyGroup.add(new T.Line(geo, nearbyLineMat));
      }
    };
    updateUserGraphics(userLoc.lat, userLoc.lon);

    const nodeMeshes: T.Mesh[] = [];
    hubPositions.forEach((pos, idx) => {
      const m = new T.Mesh(
        idx === 0 ? primaryGeo : dotGeo,
        idx === 0 ? primaryMat : dotMat,
      );
      m.position.copy(pos);
      scene.add(m);
      nodeMeshes.push(m);
    });

    const arcGeos: T.BufferGeometry[] = [];
    const arcMat = new T.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
    });
    const secondaryArcMat = new T.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.34,
    });

    hubPositions.slice(1).forEach((pos, idx) => {
      const mid = primaryPos
        .clone()
        .add(pos)
        .multiplyScalar(0.5)
        .normalize()
        .multiplyScalar(R + primaryPos.distanceTo(pos) * 0.24);
      const curve = new T.QuadraticBezierCurve3(primaryPos, mid, pos);
      const pts = curve.getPoints(44);
      const lineGeo = new T.BufferGeometry().setFromPoints(pts);
      arcGeos.push(lineGeo);
      scene.add(new T.Line(lineGeo, idx < 11 ? arcMat : secondaryArcMat));
    });

    let lastW = 0,
      lastH = 0,
      resizeRaf = 0;
    const applySize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h || (w === lastW && h === lastH)) return;
      lastW = w;
      lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    applySize();
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(applySize);
    });
    resize.observe(host);

    actionsRef.current = {
      zoom(factor) {
        const dir = camera.position.clone().sub(controls.target);
        const len = T.MathUtils.clamp(dir.length() * factor, 3.2, 9.5);
        camera.position.copy(controls.target).add(dir.setLength(len));
        controls.update();
      },
      focus(lat, lon) {
        updateUserGraphics(lat, lon);
        const dir = latLonToVec3(lat, lon, 1).normalize();
        const dist = T.MathUtils.clamp(camera.position.length(), 3.8, 5.4);
        camera.position.copy(dir.multiplyScalar(dist));
        controls.update();
      },
      reset() {
        controls.reset();
        const dir = latLonToVec3(
          userRef.current.lat,
          userRef.current.lon,
          1,
        ).normalize();
        camera.position.copy(dir.multiplyScalar(5.2));
        controls.update();
      },
    };

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const proj = new T.Vector3();

    const loop = (t: number) => {
      controls.update();
      if (!reduce) {
        const s = 1 + 0.32 * Math.sin(t * 0.003);
        pulseRing.scale.setScalar(s);
        pulseRingMat.opacity = 0.78 - (s - 1) * 1.4;
        const us = 1 + 0.36 * Math.sin(t * 0.0035 + 1.2);
        userRing.scale.setScalar(us);
        userRingMat.opacity = 0.85 - (us - 1) * 1.5;
      }

      if (calloutRef.current) {
        proj.copy(primaryPos).project(camera);
        const facing = primaryPos
          .clone()
          .normalize()
          .dot(camera.position.clone().normalize());
        if (facing > 0.05) {
          const x = (proj.x * 0.5 + 0.5) * host.clientWidth;
          const y = (-proj.y * 0.5 + 0.5) * host.clientHeight;
          calloutRef.current.style.opacity = "1";
          calloutRef.current.style.pointerEvents = "auto";
          calloutRef.current.style.transform = `translate(${Math.round(x + 18)}px, ${Math.round(y - 96)}px)`;
        } else {
          calloutRef.current.style.opacity = "0";
          calloutRef.current.style.pointerEvents = "none";
        }
      }

      if (userPinRef.current) {
        const uPos = userDot.position;
        proj.copy(uPos).project(camera);
        const facing = uPos
          .clone()
          .normalize()
          .dot(camera.position.clone().normalize());
        if (facing > 0.05) {
          const x = (proj.x * 0.5 + 0.5) * host.clientWidth;
          const y = (-proj.y * 0.5 + 0.5) * host.clientHeight;
          userPinRef.current.style.opacity = "1";
          userPinRef.current.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - 12)}px) translate(-50%, -100%)`;
        } else {
          userPinRef.current.style.opacity = "0";
        }
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeRaf);
      resize.disconnect();
      controls.dispose();
      earthTex.dispose();
      roughnessMap.dispose();
      globeGeo.dispose();
      globeMat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      dotGeo.dispose();
      dotMat.dispose();
      primaryGeo.dispose();
      primaryMat.dispose();
      pulseRingGeo.dispose();
      pulseRingMat.dispose();
      userGeo.dispose();
      userMat.dispose();
      userRingGeo.dispose();
      userRingMat.dispose();
      nearbyLineMat.dispose();
      nearbyGeos.forEach((g) => g.dispose());
      arcMat.dispose();
      secondaryArcMat.dispose();
      arcGeos.forEach((g) => g.dispose());
      renderer.dispose();
      actionsRef.current = null;
    };
  }, []);

  useEffect(() => {
    actionsRef.current?.focus(userLoc.lat, userLoc.lon);
  }, [userLoc.lat, userLoc.lon]);

  return (
    <div className="di-globe-stage" ref={hostRef}>
      {fallback ? (
        <div className="di-globe-fallback">3D Globe requires WebGL 2</div>
      ) : (
        <canvas
          ref={canvasRef}
          aria-label="3D District Intelligence Globe showing your location and nearby retinal treatment centres."
        />
      )}

      <div ref={userPinRef} className="di-user-pin">
        <span />
        <b>{userLoc.label}</b>
      </div>

      <button
        ref={calloutRef}
        type="button"
        className="di-hub-callout"
        onClick={() => onSelectHubA(treatmentHubs[0])}
      >
        <div className="di-hub-callout-top">
          <strong>District Hub A</strong>
          <span>{mode === "ai" ? "AI" : "CONV"}</span>
        </div>
        <div className="di-hub-callout-sub">Simulink Node · 24 centres</div>
        <div className="di-hub-callout-metrics">
          <div>
            <b>1,480</b>
            <small>/ day</small>
          </div>
          <span>{mode === "ai" ? "1.2 s delay" : "18.4 s delay"}</span>
        </div>
        <div className="di-hub-callout-cta">Inspect Specialist Hub →</div>
      </button>

      <div className="di-nearby-card">
        <div className="di-nearby-head">
          <strong>Nearby treatment centres</strong>
          <button type="button" onClick={onLocateUser} disabled={locating}>
            <LocateFixed />
            {locating ? "Locating…" : "My location"}
          </button>
        </div>
        <ul>
          {nearbyHubs.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => onSelectHubA(h)}>
                <div>
                  <b>{h.name}</b>
                  <small>{h.facility}</small>
                </div>
                <span>
                  {h.km} km · {h.wait}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="di-globe-controls" role="group" aria-label="Globe controls">
        <button
          type="button"
          title="Use my location"
          aria-label="Use my location"
          onClick={onLocateUser}
        >
          <LocateFixed />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => actionsRef.current?.zoom(1.18)}
        >
          <Minus />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => actionsRef.current?.zoom(0.84)}
        >
          <Plus />
        </button>
        <button
          type="button"
          aria-label="Reset globe view"
          onClick={() => actionsRef.current?.reset()}
        >
          <RotateCcw />
        </button>
      </div>
    </div>
  );
}
