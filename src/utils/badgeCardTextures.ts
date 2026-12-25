import * as THREE from 'three';
import {
  BadgeBackStats,
  getMilestoneConfigByTier,
  MilestoneTier,
} from '../config/milestoneBadges';
import { formatStampDate } from './passportUtils';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Generates crisp procedural front & back CanvasTextures matching the approved
 * WANDERER, RANGER, and LEGEND cards for the Three.js 360-degree unlock spin.
 * Zero external image/HDR downloads — works 100% offline.
 */
export function createBadgeCardTextures(params: {
  tier: MilestoneTier;
  userName: string;
  unlockedAt?: string;
  serial: string;
  stats: BadgeBackStats;
  maxAnisotropy?: number;
}): {
  frontMap: THREE.CanvasTexture;
  backMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const { tier, userName, unlockedAt, serial, stats, maxAnisotropy = 2 } = params;
  const cfg = getMilestoneConfigByTier(tier);
  const W = 570;
  const H = 810;

  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = W;
  frontCanvas.height = H;
  const f = frontCanvas.getContext('2d');

  if (f) {
    // 1. Metallic beveled outer frame
    const frameGrad = f.createLinearGradient(0, 0, W, H);
    cfg.palette.frameStops.forEach((c, i) => {
      frameGrad.addColorStop(i / Math.max(1, cfg.palette.frameStops.length - 1), c);
    });
    drawRoundedRect(f, 0, 0, W, H, 38);
    f.fillStyle = frameGrad;
    f.fill();

    // 2. Inset face panel
    const pad = 18;
    f.save();
    drawRoundedRect(f, pad, pad, W - pad * 2, H - pad * 2, 24);
    f.clip();

    if (tier === 1) {
      const pGrad = f.createLinearGradient(0, pad, 0, H - pad);
      pGrad.addColorStop(0, '#3E2614');
      pGrad.addColorStop(0.55, '#2D1A0E');
      pGrad.addColorStop(1, '#1E1109');
      f.fillStyle = pGrad;
      f.fillRect(pad, pad, W - pad * 2, H - pad * 2);

      // Vertical brushed metal grain
      for (let x = pad; x < W - pad; x += 3) {
        f.fillStyle = x % 6 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
        f.fillRect(x, pad, 1, H - pad * 2);
      }
    } else if (tier === 2) {
      const pGrad = f.createLinearGradient(0, 0, W, H);
      pGrad.addColorStop(0, '#2358B8');
      pGrad.addColorStop(0.5, '#0B2A5B');
      pGrad.addColorStop(1, '#071533');
      f.fillStyle = pGrad;
      f.fillRect(pad, pad, W - pad * 2, H - pad * 2);

      // Diagonal faceted sheen
      const sheen = f.createLinearGradient(0, H * 0.1, W, H * 0.8);
      sheen.addColorStop(0.2, 'rgba(255,255,255,0)');
      sheen.addColorStop(0.48, 'rgba(255,255,255,0.14)');
      sheen.addColorStop(0.75, 'rgba(255,255,255,0)');
      f.fillStyle = sheen;
      f.fillRect(pad, pad, W - pad * 2, H - pad * 2);
    } else {
      f.fillStyle = '#090912';
      f.fillRect(pad, pad, W - pad * 2, H - pad * 2);

      const g1 = f.createRadialGradient(W * 0.18, H * 0.25, 20, W * 0.18, H * 0.25, 340);
      g1.addColorStop(0, 'rgba(196,42,136,0.72)');
      g1.addColorStop(1, 'rgba(196,42,136,0)');
      f.fillStyle = g1;
      f.fillRect(pad, pad, W - pad * 2, H - pad * 2);

      const g2 = f.createRadialGradient(W * 0.84, H * 0.42, 20, W * 0.84, H * 0.42, 320);
      g2.addColorStop(0, 'rgba(22,196,198,0.58)');
      g2.addColorStop(1, 'rgba(22,196,198,0)');
      f.fillStyle = g2;
      f.fillRect(pad, pad, W - pad * 2, H - pad * 2);

      const g3 = f.createRadialGradient(W * 0.5, H * 0.86, 20, W * 0.5, H * 0.86, 360);
      g3.addColorStop(0, 'rgba(110,56,198,0.6)');
      g3.addColorStop(1, 'rgba(110,56,198,0)');
      f.fillStyle = g3;
      f.fillRect(pad, pad, W - pad * 2, H - pad * 2);

      // Subtle starfield dots
      for (let i = 0; i < 42; i += 1) {
        const sx = pad + ((i * 137) % (W - pad * 2));
        const sy = pad + ((i * 211) % (H - pad * 2));
        f.fillStyle = 'rgba(255,255,255,0.6)';
        f.beginPath();
        f.arc(sx, sy, i % 4 === 0 ? 2 : 1.2, 0, Math.PI * 2);
        f.fill();
      }

      // Top-right diagonal LEGENDARY ribbon
      f.save();
      f.translate(W - 64, 64);
      f.rotate(Math.PI / 4);
      const rGrad = f.createLinearGradient(-110, 0, 110, 0);
      rGrad.addColorStop(0, '#FFF2BD');
      rGrad.addColorStop(0.55, '#D9A438');
      rGrad.addColorStop(1, '#8A5D0A');
      f.fillStyle = rGrad;
      f.fillRect(-130, -18, 260, 36);
      f.fillStyle = '#1A1102';
      f.font = '800 15px "Plus Jakarta Sans", sans-serif';
      f.textAlign = 'center';
      f.textBaseline = 'middle';
      f.fillText('LEGENDARY', 0, 1);
      f.restore();
    }

    // 3. Top tier label
    const tierRoman = tier === 1 ? 'I' : tier === 2 ? 'II' : 'III';
    f.fillStyle = tier === 1 ? '#E6C7A3' : tier === 2 ? '#DCE8F8' : '#F6E7FF';
    f.font = '600 19px "Plus Jakarta Sans", sans-serif';
    f.textAlign = 'center';
    f.fillText(`TIER ${tierRoman}  ·  ${cfg.statusLabel}`, W / 2, 92);

    // 4. Center Raised Circular Medallion Emblem
    const cx = W / 2;
    const cy = 290;
    f.save();
    f.shadowColor = 'rgba(0,0,0,0.62)';
    f.shadowBlur = 30;
    f.shadowOffsetY = 16;
    const medGrad = f.createRadialGradient(cx - 32, cy - 38, 12, cx, cy, 118);
    if (tier === 1) {
      medGrad.addColorStop(0, '#E9B97E');
      medGrad.addColorStop(0.55, '#B88149');
      medGrad.addColorStop(1, '#5A3415');
    } else if (tier === 2) {
      medGrad.addColorStop(0, '#FFFFFF');
      medGrad.addColorStop(0.55, '#CBD9EB');
      medGrad.addColorStop(1, '#6C84A0');
    } else {
      medGrad.addColorStop(0, '#FFF7C4');
      medGrad.addColorStop(0.45, '#FFD23F');
      medGrad.addColorStop(1, '#A66500');
    }
    f.beginPath();
    f.arc(cx, cy, 108, 0, Math.PI * 2);
    f.fillStyle = medGrad;
    f.fill();
    f.restore();

    if (tier === 2) {
      // Sapphire winged globe inside platinum medallion
      f.fillStyle = '#B8CADF';
      f.strokeStyle = '#284266';
      f.lineWidth = 2;
      for (const dir of [-1, 1]) {
        for (const [oy, len] of [[-12, 86], [0, 78], [14, 62]]) {
          f.beginPath();
          f.ellipse(cx + dir * 56, cy + oy, len * 0.42, 8, dir * 0.14, 0, Math.PI * 2);
          f.fill();
          f.stroke();
        }
      }
      f.beginPath();
      f.arc(cx, cy + 4, 42, 0, Math.PI * 2);
      f.fillStyle = '#0D295B';
      f.fill();
      f.lineWidth = 3;
      f.strokeStyle = '#E6F0FA';
      f.stroke();
      f.beginPath();
      f.ellipse(cx, cy + 4, 18, 41, 0, 0, Math.PI * 2);
      f.strokeStyle = 'rgba(220,235,255,0.8)';
      f.lineWidth = 2;
      f.stroke();
      f.beginPath();
      f.moveTo(cx - 41, cy + 4);
      f.lineTo(cx + 41, cy + 4);
      f.stroke();
      f.beginPath();
      f.arc(cx, cy - 52, 8, 0, Math.PI * 2);
      f.fillStyle = '#93C5FD';
      f.fill();
    } else {
      // Engraved 4-point compass rose (Wanderer & Legend)
      if (tier === 3) {
        for (const [dx, dy] of [[-58, -58], [58, -58], [58, 58], [-58, 58]]) {
          f.strokeStyle = 'rgba(255,249,220,0.85)';
          f.lineWidth = 2.5;
          f.beginPath();
          f.moveTo(cx, cy);
          f.lineTo(cx + dx, cy + dy);
          f.stroke();
          f.fillStyle = '#FFFFFF';
          f.beginPath();
          f.arc(cx + dx, cy + dy, 6.5, 0, Math.PI * 2);
          f.fill();
        }
      }
      f.beginPath();
      const pts = [
        [0, -82], [18, -18], [82, 0], [18, 18],
        [0, 82], [-18, 18], [-82, 0], [-18, -18],
      ];
      pts.forEach(([px, py], i) => {
        if (i === 0) f.moveTo(cx + px, cy + py);
        else f.lineTo(cx + px, cy + py);
      });
      f.closePath();
      f.fillStyle = tier === 3 ? '#FFD447' : '#C98E52';
      f.fill();
      f.lineWidth = 4;
      f.strokeStyle = tier === 3 ? '#4D2E00' : '#361B07';
      f.stroke();
      f.beginPath();
      f.arc(cx, cy, 11, 0, Math.PI * 2);
      f.fillStyle = tier === 3 ? '#FFFFFF' : '#FFF0D6';
      f.fill();
      f.stroke();
    }

    // 5. Cinzel Badge Title + Threshold + Tagline
    f.save();
    f.textAlign = 'center';
    f.shadowColor =
      tier === 3
        ? 'rgba(255,200,72,0.75)'
        : tier === 2
          ? 'rgba(147,197,253,0.6)'
          : 'rgba(240,194,138,0.45)';
    f.shadowBlur = 22;
    f.fillStyle = tier === 3 ? '#FFE48B' : tier === 2 ? '#FFFFFF' : '#F0C892';
    f.font = '800 54px Cinzel, Georgia, serif';
    f.fillText(cfg.name, W / 2, 496);
    f.restore();

    f.fillStyle = tier === 1 ? '#F2D6B4' : tier === 2 ? '#E4EFFC' : '#F7E9C4';
    f.font = '600 22px "Plus Jakarta Sans", sans-serif';
    f.textAlign = 'center';
    f.fillText(`${cfg.threshold}  STAMPS`, W / 2, 554);

    f.fillStyle = 'rgba(255,255,255,0.88)';
    f.font = 'italic 22px "DM Sans", sans-serif';
    f.fillText(cfg.subtitle, W / 2, 622);

    // 6. Hairline Divider & Footer
    f.strokeStyle =
      tier === 3
        ? 'rgba(255,211,107,0.55)'
        : tier === 2
          ? 'rgba(220,232,248,0.5)'
          : 'rgba(230,192,147,0.45)';
    f.lineWidth = 1.5;
    f.beginPath();
    f.moveTo(46, 694);
    f.lineTo(W - 46, 694);
    f.stroke();

    const dateLabel = unlockedAt
      ? formatStampDate(unlockedAt).toUpperCase()
      : '21 DEC 2026';
    f.textAlign = 'left';
    f.fillStyle = '#FFFFFF';
    f.font = '600 18px "Plus Jakarta Sans", sans-serif';
    f.fillText((userName || 'TRAVELER').toUpperCase().slice(0, 22), 46, 732);
    f.fillStyle = 'rgba(255,255,255,0.75)';
    f.font = '500 17px "DM Sans", sans-serif';
    f.fillText(dateLabel, 46, 758);

    f.textAlign = 'right';
    f.fillStyle = tier === 3 ? '#F5DFAA' : tier === 2 ? '#E2ECF9' : '#EAD1B1';
    f.font = '600 18px monospace';
    f.fillText(serial, W - 46, 745);

    f.restore();
  }

  // BACK FACE: glimpseable traveler stats sheet during 360-degree spins
  const backCanvas = document.createElement('canvas');
  backCanvas.width = W;
  backCanvas.height = H;
  const b = backCanvas.getContext('2d');
  if (b) {
    const frameGrad = b.createLinearGradient(0, 0, W, H);
    cfg.palette.frameStops.forEach((c, i) => {
      frameGrad.addColorStop(i / Math.max(1, cfg.palette.frameStops.length - 1), c);
    });
    drawRoundedRect(b, 0, 0, W, H, 38);
    b.fillStyle = frameGrad;
    b.fill();

    const pad = 18;
    b.save();
    drawRoundedRect(b, pad, pad, W - pad * 2, H - pad * 2, 24);
    b.clip();
    b.fillStyle = cfg.palette.panelDeep;
    b.fillRect(pad, pad, W - pad * 2, H - pad * 2);

    b.fillStyle = cfg.palette.highlight;
    b.font = '700 18px "Plus Jakarta Sans", sans-serif';
    b.textAlign = 'left';
    b.fillText('TRAVELER STATS', 52, 86);
    b.fillStyle = tier === 3 ? '#FFE48B' : '#FFFFFF';
    b.font = '700 32px Cinzel, Georgia, serif';
    b.fillText(cfg.name, 52, 128);

    b.strokeStyle = 'rgba(255,255,255,0.22)';
    b.lineWidth = 1.5;
    b.beginPath();
    b.moveTo(52, 152);
    b.lineTo(W - 52, 152);
    b.stroke();

    const rows: Array<[string, string]> = [];
    rows.push(['TOTAL STAMPS', `${stats.totalStamps || cfg.threshold}`]);
    if (stats.citiesVisited > 0) rows.push(['CITIES VISITED', `${stats.citiesVisited}`]);
    if (stats.countriesVisited > 0) rows.push(['COUNTRIES', `${stats.countriesVisited}`]);
    if (stats.distanceKm > 0) rows.push(['DISTANCE', `${Math.round(stats.distanceKm)} KM`]);
    if (stats.firstStampDate) rows.push(['FIRST STAMP', stats.firstStampDate.toUpperCase()]);
    if (stats.topTag) rows.push(['TOP TAG', stats.topTag.toUpperCase()]);

    rows.slice(0, 6).forEach(([label, val], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const rx = 52 + col * 242;
      const ry = 230 + row * 124;
      b.fillStyle = 'rgba(255,255,255,0.62)';
      b.font = '600 15px "Plus Jakarta Sans", sans-serif';
      b.fillText(label, rx, ry);
      b.fillStyle = tier === 3 ? '#FFE48B' : '#FFFFFF';
      b.font = '700 32px "Plus Jakarta Sans", sans-serif';
      b.fillText(val.slice(0, 12), rx, ry + 42);
    });

    b.textAlign = 'center';
    b.fillStyle = cfg.palette.highlight;
    b.font = '600 20px monospace';
    b.fillText(serial, W / 2, H - 72);
    b.restore();
  }

  const frontMap = new THREE.CanvasTexture(frontCanvas);
  frontMap.colorSpace = THREE.SRGBColorSpace;
  frontMap.anisotropy = Math.max(1, maxAnisotropy);
  frontMap.needsUpdate = true;

  const backMap = new THREE.CanvasTexture(backCanvas);
  backMap.colorSpace = THREE.SRGBColorSpace;
  backMap.anisotropy = Math.max(1, maxAnisotropy);
  backMap.needsUpdate = true;

  return {
    frontMap,
    backMap,
    dispose: () => {
      frontMap.dispose();
      backMap.dispose();
    },
  };
}
