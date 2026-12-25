import * as THREE from 'three';

type LngLat = [number, number];

// Simplified real-world landmass polygons in [lng, lat] degrees so the matte
// terracotta dotted-land texture reads as Earth from every spin angle with zero
// external asset requests.
const CONTINENT_POLYGONS: LngLat[][] = [
  // North America
  [
    [-168, 66], [-162, 55], [-145, 60], [-130, 54], [-125, 48], [-122, 37],
    [-115, 31], [-105, 20], [-95, 16], [-85, 10], [-78, 8], [-82, 14],
    [-87, 21], [-97, 22], [-96, 29], [-83, 29], [-80, 25], [-75, 35],
    [-70, 42], [-60, 46], [-56, 53], [-64, 60], [-78, 63], [-95, 69],
    [-125, 71], [-152, 71],
  ],
  // Greenland
  [
    [-52, 60], [-42, 60], [-20, 70], [-18, 80], [-45, 83], [-68, 78], [-58, 68],
  ],
  // South America
  [
    [-79, 9], [-72, 11], [-62, 10], [-50, 1], [-35, -6], [-38, -14],
    [-42, -23], [-52, -33], [-60, -40], [-66, -54], [-73, -55], [-75, -43],
    [-71, -30], [-71, -18], [-81, -5],
  ],
  // Europe + Asia (Eurasia)
  [
    [-9, 37], [-9, 43], [-2, 48], [5, 52], [9, 57], [5, 62], [18, 69],
    [32, 70], [42, 67], [60, 70], [82, 73], [112, 75], [140, 72], [170, 66],
    [164, 58], [150, 59], [142, 50], [135, 42], [128, 35], [122, 39], [122, 30],
    [118, 22], [108, 20], [109, 12], [103, 1], [99, 12], [96, 17], [91, 22],
    [88, 22], [80, 8], [76, 8], [72, 20], [67, 25], [60, 25], [56, 26],
    [59, 22], [44, 13], [36, 22], [35, 31], [35, 36], [26, 39], [23, 37],
    [18, 41], [13, 45], [8, 43], [3, 42], [-5, 36],
  ],
  // UK & Ireland
  [
    [-8, 52], [-6, 58], [1, 58], [2, 51], [-5, 50],
  ],
  // Africa
  [
    [-17, 15], [-17, 21], [-10, 31], [-5, 35], [10, 37], [15, 32], [25, 32],
    [32, 31], [39, 22], [43, 12], [51, 11], [45, 2], [41, -10], [36, -24],
    [28, -33], [18, -34], [14, -22], [11, -6], [8, 4], [-5, 5], [-13, 9],
  ],
  // Madagascar
  [
    [44, -25], [47, -25], [50, -13], [48, -13], [44, -18],
  ],
  // Australia
  [
    [114, -22], [122, -16], [131, -12], [136, -12], [142, -11], [149, -20],
    [153, -28], [150, -37], [141, -38], [132, -32], [122, -34], [115, -34],
    [113, -26],
  ],
  // Japan
  [
    [130, 31], [135, 33], [141, 36], [144, 44], [141, 45], [138, 39], [131, 34],
  ],
  // Indonesia simplified
  [
    [95, 5], [105, -6], [118, -8], [120, -6], [105, -1], [98, 3],
  ],
  // Sri Lanka
  [
    [79.7, 9.7], [81.8, 7.2], [80.7, 5.9], [79.8, 7.2],
  ],
];

// Slightly refined India highlight outline so Karvaan's home region glows subtly
// on the matte terracotta globe.
const INDIA_HIGHLIGHT_POLYGON: LngLat[] = [
  [68.2, 23.6], [70.2, 20.8], [72.6, 21.1], [72.9, 18.8], [74.2, 15.0],
  [76.2, 9.8], [77.5, 8.1], [79.2, 9.2], [80.3, 13.0], [83.2, 17.7],
  [87.0, 21.5], [89.0, 22.0], [89.8, 25.4], [94.8, 27.9], [97.1, 28.0],
  [93.2, 24.0], [90.2, 25.0], [88.0, 27.8], [84.2, 27.4], [79.4, 30.8],
  [77.8, 34.4], [74.2, 34.2], [74.0, 30.0], [70.2, 27.0],
];

function pointInPolygon(lng: number, lat: number, polygon: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];

    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isLand(lng: number, lat: number): boolean {
  if (pointInPolygon(lng, lat, INDIA_HIGHLIGHT_POLYGON)) return true;
  for (let i = 0; i < CONTINENT_POLYGONS.length; i += 1) {
    if (pointInPolygon(lng, lat, CONTINENT_POLYGONS[i])) return true;
  }
  return false;
}

function projectToCanvas(
  lng: number,
  lat: number,
  width: number,
  height: number
): [number, number] {
  const x = ((lng + 180) / 360) * width;
  const y = ((90 - lat) / 180) * height;
  return [x, y];
}

function tracePolygon(
  ctx: CanvasRenderingContext2D,
  polygon: LngLat[],
  width: number,
  height: number
) {
  if (polygon.length === 0) return;
  ctx.beginPath();
  polygon.forEach(([lng, lat], idx) => {
    const [x, y] = projectToCanvas(lng, lat, width, height);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

export interface ProceduralGlobeTextures {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates lightweight procedural matte-terracotta dotted-land CanvasTextures
 * matching Three.js SphereGeometry UV mapping (zero external downloads).
 */
export function createTerracottaGlobeTextures(
  maxAnisotropy = 1
): ProceduralGlobeTextures {
  const width = 1024;
  const height = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d');

  if (cCtx && bCtx && rCtx) {
    // 1. Matte roasted terracotta ceramic base gradient
    const oceanGrad = cCtx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0, '#73311a');
    oceanGrad.addColorStop(0.22, '#994728');
    oceanGrad.addColorStop(0.5, '#aa5231');
    oceanGrad.addColorStop(0.78, '#8f3f22');
    oceanGrad.addColorStop(1, '#6e2e18');
    cCtx.fillStyle = oceanGrad;
    cCtx.fillRect(0, 0, width, height);

    bCtx.fillStyle = '#5c5c5c';
    bCtx.fillRect(0, 0, width, height);

    // High roughness (matte clay ocean ~0.88 -> grayscale ~224)
    rCtx.fillStyle = '#e0e0e0';
    rCtx.fillRect(0, 0, width, height);

    // 2. Subtle organic terracotta speckle grain (deterministic LCG)
    let seed = 42197;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 4200; i += 1) {
      const gx = rand() * width;
      const gy = rand() * height;
      const gr = 0.6 + rand() * 1.4;
      const alpha = 0.03 + rand() * 0.045;
      cCtx.fillStyle =
        rand() > 0.5
          ? `rgba(255, 224, 198, ${alpha})`
          : `rgba(74, 28, 12, ${alpha})`;
      cCtx.beginPath();
      cCtx.arc(gx, gy, gr, 0, Math.PI * 2);
      cCtx.fill();

      const bVal = 84 + Math.floor(rand() * 24);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(gx, gy, 1.5, 1.5);
    }

    // 3. Soft tonal continent under-fills for readability at oblique angles
    for (const poly of CONTINENT_POLYGONS) {
      tracePolygon(cCtx, poly, width, height);
      cCtx.fillStyle = 'rgba(232, 178, 136, 0.13)';
      cCtx.fill();
    }

    // Subtle glowing warm fill specifically over India
    tracePolygon(cCtx, INDIA_HIGHLIGHT_POLYGON, width, height);
    cCtx.fillStyle = 'rgba(255, 210, 170, 0.24)';
    cCtx.fill();
    cCtx.strokeStyle = 'rgba(255, 229, 204, 0.5)';
    cCtx.lineWidth = 1.4;
    cCtx.stroke();

    // 4. Fine warm graticule lines every 30°
    cCtx.strokeStyle = 'rgba(255, 228, 205, 0.12)';
    cCtx.lineWidth = 0.9;
    for (let lng = -150; lng <= 180; lng += 30) {
      const [x] = projectToCanvas(lng, 0, width, height);
      cCtx.beginPath();
      cCtx.moveTo(x, 0);
      cCtx.lineTo(x, height);
      cCtx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const [, y] = projectToCanvas(0, lat, width, height);
      cCtx.beginPath();
      cCtx.moveTo(0, y);
      cCtx.lineTo(width, y);
      cCtx.stroke();
    }

    // Equator hairline slightly brighter
    const [, eqY] = projectToCanvas(0, 0, width, height);
    cCtx.strokeStyle = 'rgba(246, 209, 168, 0.26)';
    cCtx.lineWidth = 1.25;
    cCtx.beginPath();
    cCtx.moveTo(0, eqY);
    cCtx.lineTo(width, eqY);
    cCtx.stroke();

    // 5. Dotted-land relief grid across continents
    const latStep = 2.8;
    for (let lat = -58; lat <= 80; lat += latStep) {
      const cosLat = Math.max(0.28, Math.cos((lat * Math.PI) / 180));
      const lngStep = latStep / cosLat;
      for (let lng = -178; lng <= 178; lng += lngStep) {
        if (!isLand(lng, lat)) continue;
        const inIndia = pointInPolygon(lng, lat, INDIA_HIGHLIGHT_POLYGON);
        const [px, py] = projectToCanvas(lng, lat, width, height);
        const radius = inIndia ? 2.15 : 1.75;

        cCtx.fillStyle = inIndia ? '#fff1df' : '#f1cfb1';
        cCtx.beginPath();
        cCtx.arc(px, py, radius, 0, Math.PI * 2);
        cCtx.fill();

        // Raised dot bump & slightly satin ceramic roughness contrast (~0.68 -> 174)
        bCtx.fillStyle = inIndia ? '#f0f0f0' : '#d8d8d8';
        bCtx.beginPath();
        bCtx.arc(px, py, radius + 0.3, 0, Math.PI * 2);
        bCtx.fill();

        rCtx.fillStyle = inIndia ? '#a6a6a6' : '#bcbcbc';
        rCtx.beginPath();
        rCtx.arc(px, py, radius + 0.2, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = Math.max(1, maxAnisotropy);
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = Math.max(1, maxAnisotropy);
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = Math.max(1, maxAnisotropy);
  roughnessMap.needsUpdate = true;

  return {
    colorMap,
    bumpMap,
    roughnessMap,
    dispose: () => {
      colorMap.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}
