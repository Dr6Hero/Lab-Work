import { MAX_BASE64_CHARS, MAX_IMAGE_DIMENSION } from '../types';
import type { CompressedPhotoResult } from './utils';

export type ScanFilter = 'scan' | 'bw' | 'original';

export interface Point2D {
  x: number; // normalized 0..1 relative to image width
  y: number; // normalized 0..1 relative to image height
}

/** Order: Top-Left, Top-Right, Bottom-Right, Bottom-Left */
export type QuadCorners = [Point2D, Point2D, Point2D, Point2D];

export const DEFAULT_PAPER_CORNERS: QuadCorners = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

export const FULL_IMAGE_CORNERS: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/**
 * Solves an 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-10) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes the 3x3 projective homography mapping destination rectangle
 * (0,0)-(dstW,0)-(dstW,dstH)-(0,dstH) back to source quad (tl, tr, br, bl).
 */
function computeInverseHomography(
  dstW: number,
  dstH: number,
  srcQuad: [Point2D, Point2D, Point2D, Point2D]
): number[] | null {
  const dst: Point2D[] = [
    { x: 0, y: 0 },
    { x: dstW, y: 0 },
    { x: dstW, y: dstH },
    { x: 0, y: dstH },
  ];

  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = dst[i].x;
    const y = dst[i].y;
    const u = srcQuad[i].x;
    const v = srcQuad[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solveLinearSystem(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Estimates local background illumination via a downsampled separable box blur
 * so uneven room shadows and warm tint are normalized cleanly without losing color stamps.
 */
function applyDocumentFilter(imageData: ImageData, filter: ScanFilter): void {
  if (filter === 'original') return;

  const { data, width, height } = imageData;
  const totalPixels = width * height;

  // Build coarse background grid (~48x48 max) for fast shadow removal
  const gridStep = Math.max(8, Math.round(Math.max(width, height) / 40));
  const gw = Math.ceil(width / gridStep);
  const gh = Math.ceil(height / gridStep);
  const bgLuma = new Float32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    const y0 = gy * gridStep;
    const y1 = Math.min(height, y0 + gridStep);
    for (let gx = 0; gx < gw; gx++) {
      const x0 = gx * gridStep;
      const x1 = Math.min(width, x0 + gridStep);
      // Sample top percentile brightness inside cell to approximate paper white
      const samples: number[] = [];
      const stride = Math.max(1, Math.floor((x1 - x0) / 5));
      for (let y = y0; y < y1; y += stride) {
        for (let x = x0; x < x1; x += stride) {
          const i = (y * width + x) * 4;
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          samples.push(lum);
        }
      }
      if (samples.length === 0) {
        bgLuma[gy * gw + gx] = 220;
      } else {
        samples.sort((a, b) => a - b);
        // 80th percentile avoids dark text pulling background down
        const p80 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.8))];
        bgLuma[gy * gw + gx] = Math.max(95, p80);
      }
    }
  }

  // Smooth the coarse background grid (2 passes)
  const temp = new Float32Array(gw * gh);
  for (let pass = 0; pass < 2; pass++) {
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        let sum = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = gy + dy;
          if (ny < 0 || ny >= gh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = gx + dx;
            if (nx < 0 || nx >= gw) continue;
            sum += bgLuma[ny * gw + nx];
            count++;
          }
        }
        temp[gy * gw + gx] = sum / count;
      }
    }
    bgLuma.set(temp);
  }

  const sampleBg = (x: number, y: number): number => {
    const fx = Math.max(0, Math.min(gw - 1.001, (x / gridStep) - 0.5));
    const fy = Math.max(0, Math.min(gh - 1.001, (y / gridStep) - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const top = bgLuma[y0 * gw + x0] * (1 - tx) + bgLuma[y0 * gw + x1] * tx;
    const bot = bgLuma[y1 * gw + x0] * (1 - tx) + bgLuma[y1 * gw + x1] * tx;
    return top * (1 - ty) + bot * ty;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const bg = sampleBg(x, y);
      const gain = Math.min(2.1, 245 / Math.max(bg, 60));

      let r = data[idx] * gain;
      let g = data[idx + 1] * gain;
      let b = data[idx + 2] * gain;

      if (filter === 'bw') {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        // Smooth high-contrast curve: crisp white background, sharp dark ink
        let out: number;
        if (lum > 205) {
          out = 255;
        } else if (lum < 115) {
          out = lum * 0.55;
        } else {
          out = ((lum - 115) / 90) * (255 - 115 * 0.55) + 115 * 0.55;
        }
        const v = clampByte(out);
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
      } else {
        // 'scan': crisp document color (lifts paper white while keeping ink & colored flags)
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 224) {
          // Whiten near-white paper grain gently
          const blend = Math.min(1, (lum - 224) / 24);
          r = r * (1 - blend) + 255 * blend;
          g = g * (1 - blend) + 255 * blend;
          b = b * (1 - blend) + 255 * blend;
        }
        // Subtle S-curve contrast around midtones
        const contrast = 1.18;
        r = (r - 135) * contrast + 140;
        g = (g - 135) * contrast + 140;
        b = (b - 135) * contrast + 140;

        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
      }
    }
  }

  // Tiny guard for unused variable lint
  if (totalPixels < 0) return;
}

/**
 * Warps the selected 4-corner quad from the source canvas into a flat rectangular canvas
 * and applies the requested document scan filter.
 */
export function warpAndEnhancePaper(
  sourceCanvas: HTMLCanvasElement,
  corners: QuadCorners,
  filter: ScanFilter,
  maxDimension: number = MAX_IMAGE_DIMENSION
): HTMLCanvasElement {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  const srcPx: [Point2D, Point2D, Point2D, Point2D] = [
    { x: corners[0].x * sw, y: corners[0].y * sh },
    { x: corners[1].x * sw, y: corners[1].y * sh },
    { x: corners[2].x * sw, y: corners[2].y * sh },
    { x: corners[3].x * sw, y: corners[3].y * sh },
  ];

  const dist = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y);
  const topW = dist(srcPx[0], srcPx[1]);
  const botW = dist(srcPx[3], srcPx[2]);
  const leftH = dist(srcPx[0], srcPx[3]);
  const rightH = dist(srcPx[1], srcPx[2]);

  let outW = Math.max(200, Math.round(Math.max(topW, botW)));
  let outH = Math.max(200, Math.round(Math.max(leftH, rightH)));

  const scale = Math.min(1, maxDimension / Math.max(outW, outH));
  outW = Math.max(120, Math.round(outW * scale));
  outH = Math.max(120, Math.round(outH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Could not initialize canvas for document scan.');

  const srcCtx = sourceCanvas.getContext('2d');
  if (!srcCtx) throw new Error('Could not read source image canvas.');

  const H = computeInverseHomography(outW - 1, outH - 1, srcPx);
  if (!H) {
    outCtx.fillStyle = '#FFFFFF';
    outCtx.fillRect(0, 0, outW, outH);
    outCtx.drawImage(sourceCanvas, 0, 0, outW, outH);
  } else {
    const srcImg = srcCtx.getImageData(0, 0, sw, sh);
    const srcData = srcImg.data;
    const dstImg = outCtx.createImageData(outW, outH);
    const dstData = dstImg.data;

    const maxX = sw - 1;
    const maxY = sh - 1;

    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const denom = H[6] * x + H[7] * y + H[8];
        const sx = (H[0] * x + H[1] * y + H[2]) / denom;
        const sy = (H[3] * x + H[4] * y + H[5]) / denom;
        const di = (y * outW + x) * 4;

        if (sx < 0 || sy < 0 || sx >= maxX || sy >= maxY) {
          dstData[di] = 255;
          dstData[di + 1] = 255;
          dstData[di + 2] = 255;
          dstData[di + 3] = 255;
          continue;
        }

        const x0 = sx | 0;
        const y0 = sy | 0;
        const fx = sx - x0;
        const fy = sy - y0;
        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        dstData[di] =
          srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
        dstData[di + 1] =
          srcData[i00 + 1] * w00 +
          srcData[i10 + 1] * w10 +
          srcData[i01 + 1] * w01 +
          srcData[i11 + 1] * w11;
        dstData[di + 2] =
          srcData[i00 + 2] * w00 +
          srcData[i10 + 2] * w10 +
          srcData[i01 + 2] * w01 +
          srcData[i11 + 2] * w11;
        dstData[di + 3] = 255;
      }
    }

    applyDocumentFilter(dstImg, filter);
    outCtx.putImageData(dstImg, 0, 0);
  }

  return outCanvas;
}

/** Rotates a canvas 90 degrees clockwise. */
export function rotateCanvas90CW(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.height;
  out.height = src.width;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas rotation unavailable.');
  ctx.translate(out.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return out;
}

/** Loads an image File into a bounded working canvas (<= 1600px max edge for snappy warping). */
export async function loadFileToCanvas(file: File, maxEdge = 1600): Promise<HTMLCanvasElement> {
  const loadFromSrc = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = src;
    });

  let img: HTMLImageElement;
  const url = URL.createObjectURL(file);
  try {
    try {
      img = await loadFromSrc(url);
    } catch {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read selected image file.'));
        reader.readAsDataURL(file);
      });
      img = await loadFromSrc(dataUrl);
    }
  } finally {
    URL.revokeObjectURL(url);
  }

  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) {
    throw new Error('Selected image has invalid dimensions.');
  }
  const scale = Math.min(1, maxEdge / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize image canvas.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

/**
 * Compresses a scanned canvas to JPEG raw base64 (<= 680000 chars) compatible with Android LabPass.
 */
export function compressCanvasToJpegBase64(
  scannedCanvas: HTMLCanvasElement,
  fileNameBase = 'scanned-result'
): CompressedPhotoResult {
  const dimensionCaps = [MAX_IMAGE_DIMENSION, 1080, 920, 760];
  const qualities = [0.84, 0.74, 0.64, 0.54, 0.44, 0.34];

  const workCanvas = document.createElement('canvas');
  const ctx = workCanvas.getContext('2d');
  if (!ctx) throw new Error('Compression canvas unavailable.');

  for (const maxDim of dimensionCaps) {
    const scale = Math.min(1, maxDim / Math.max(scannedCanvas.width, scannedCanvas.height));
    const tw = Math.max(1, Math.round(scannedCanvas.width * scale));
    const th = Math.max(1, Math.round(scannedCanvas.height * scale));
    workCanvas.width = tw;
    workCanvas.height = th;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, tw, th);
    ctx.drawImage(scannedCanvas, 0, 0, tw, th);

    for (const q of qualities) {
      const dataUrl = workCanvas.toDataURL('image/jpeg', q);
      const rawBase64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
      if (rawBase64.length <= MAX_BASE64_CHARS) {
        const cleanBase = fileNameBase.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60) || 'scanned-result';
        return {
          fileName: `${cleanBase}.jpg`,
          mimeType: 'image/jpeg',
          base64Data: rawBase64,
          width: tw,
          height: th,
          approxBytes: Math.round((rawBase64.length * 3) / 4),
        };
      }
    }
  }

  throw new Error('Scanned paper is still too large after compression. Try the B&W filter.');
}
