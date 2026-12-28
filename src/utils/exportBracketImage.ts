import type { TournamentState } from '../types';
import { containsArabic, formatWesternNumber } from '../i18n';
import { normalizeNameKey } from '../tournament/seedingEngine';
import {
  BRACKET_GEOMETRY,
  CANVAS_H,
  CANVAS_W,
  GROUP_FRAMES,
  type PlaqueSpec,
} from '../tournament/bracketGeometry';
import { CHAMPIONSHIP_LOGO_SRC } from '../components/ChampionshipLogo';

export interface ExportBracketOptions {
  tournament: TournamentState;
  rankByName?: Record<string, number>;
  rankBySeatKey?: Record<string, number>;
  vsLabel?: string;
  fileName?: string;
}

const EXPORT_SCALE = 2; // 3200 x 2020 crisp HD output

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<readonly [number, number]>
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i][0], points[i][1]);
  }
  ctx.closePath();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2);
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

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}${ellipsis}`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}${ellipsis}`;
}

function traceConnectorPath(ctx: CanvasRenderingContext2D, d: string): void {
  const tokens = d.trim().split(/\s+/);
  let i = 0;
  let curX = 0;
  let curY = 0;
  ctx.beginPath();
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === 'M') {
      curX = Number(tokens[i++]);
      curY = Number(tokens[i++]);
      ctx.moveTo(curX, curY);
    } else if (cmd === 'H') {
      curX = Number(tokens[i++]);
      ctx.lineTo(curX, curY);
    } else if (cmd === 'V') {
      curY = Number(tokens[i++]);
      ctx.lineTo(curX, curY);
    }
  }
}

function drawCrownIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const hw = size * 0.5;
  const hh = size * 0.4;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + hh);
  ctx.lineTo(cx - hw * 0.9, cy - hh * 0.5);
  ctx.lineTo(cx - hw * 0.3, cy + hh * 0.15);
  ctx.lineTo(cx, cy - hh);
  ctx.lineTo(cx + hw * 0.3, cy + hh * 0.15);
  ctx.lineTo(cx + hw * 0.9, cy - hh * 0.5);
  ctx.lineTo(cx + hw, cy + hh);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLionLogoScreenBlended(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  size: number
): void {
  if (!img) return;
  const ratio = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
  const drawW = ratio >= 1 ? size : size * ratio;
  const drawH = ratio >= 1 ? size / ratio : size;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.filter = 'brightness(1.1) contrast(1.25)';
  ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  ctx.restore();
}

/**
 * Generates and downloads a crisp 3200x2020 (2x Retina) PNG image of the entire
 * 64-participant Ramadan Champions League bracket diagram.
 */
export async function exportBracketChartPng(options: ExportBracketOptions): Promise<void> {
  const {
    tournament,
    rankByName,
    rankBySeatKey,
    vsLabel = 'VS',
    fileName = 'ramadan-champions-bracket-64.png',
  } = options;

  try {
    await document.fonts.ready;
  } catch {
    // Continue gracefully if FontFaceSet is unavailable
  }

  const logoImg = await loadImageSafe(CHAMPIONSHIP_LOGO_SRC);

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W * EXPORT_SCALE;
  canvas.height = CANVAS_H * EXPORT_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  ctx.scale(EXPORT_SCALE, EXPORT_SCALE);

  // Layer 0: Pitch-black obsidian backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  bgGrad.addColorStop(0, '#020305');
  bgGrad.addColorStop(0.5, '#040508');
  bgGrad.addColorStop(1, '#020305');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Subtle dark angular geometric shards
  ctx.save();
  ctx.fillStyle = '#0B0D12';
  ctx.globalAlpha = 0.88;
  const primaryShards: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [[820, 210], [1320, 0], [1600, 0], [1600, 260], [1120, 420]],
    [[0, 0], [320, 0], [470, 190], [250, 360], [0, 240]],
    [[560, 540], [800, 350], [960, 480], [710, 740], [530, 680]],
    [[940, 560], [1290, 390], [1440, 540], [1070, 790]],
    [[780, 750], [950, 690], [1050, 860], [850, 940]],
  ];
  for (const pts of primaryShards) {
    drawPolygon(ctx, pts);
    ctx.fill();
  }
  ctx.fillStyle = '#0E1118';
  ctx.globalAlpha = 0.55;
  const secondaryShards: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [[1030, 120], [1480, 10], [1560, 150], [1160, 310]],
    [[340, 380], [570, 290], [620, 440], [390, 560]],
    [[640, 810], [830, 720], [890, 890], [700, 980]],
  ];
  for (const pts of secondaryShards) {
    drawPolygon(ctx, pts);
    ctx.fill();
  }
  ctx.restore();

  // Eight chamfered crimson group frames (GROUP A-D Left, E-H Right)
  for (const gf of GROUP_FRAMES) {
    const bevel = 28;
    const isLeft = gf.wing === 'left';
    const outerX = isLeft ? 18 : CANVAS_W - 18;
    const bevelX = isLeft ? outerX + bevel : outerX - bevel;
    const innerX = isLeft ? 198 : CANVAS_W - 198;
    const labelX = isLeft ? 50 : CANVAS_W - 50;

    const fillGrad = ctx.createLinearGradient(outerX, 0, innerX, 0);
    fillGrad.addColorStop(0, 'rgba(220, 38, 38, 0.22)');
    fillGrad.addColorStop(0.62, 'rgba(153, 27, 27, 0.08)');
    fillGrad.addColorStop(1, 'rgba(127, 29, 29, 0)');

    const strokeGrad = ctx.createLinearGradient(outerX, 0, innerX, 0);
    strokeGrad.addColorStop(0, 'rgba(239, 68, 68, 0.96)');
    strokeGrad.addColorStop(0.72, 'rgba(220, 38, 38, 0.90)');
    strokeGrad.addColorStop(1, 'rgba(220, 38, 38, 0.35)');

    ctx.beginPath();
    ctx.moveTo(innerX, gf.topY);
    ctx.lineTo(bevelX, gf.topY);
    ctx.lineTo(outerX, gf.topY + bevel);
    ctx.lineTo(outerX, gf.botY - bevel);
    ctx.lineTo(bevelX, gf.botY);
    ctx.lineTo(innerX, gf.botY);
    ctx.closePath();
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Open-edge crimson glow stroke
    ctx.beginPath();
    ctx.moveTo(innerX, gf.topY);
    ctx.lineTo(bevelX, gf.topY);
    ctx.lineTo(outerX, gf.topY + bevel);
    ctx.lineTo(outerX, gf.botY - bevel);
    ctx.lineTo(bevelX, gf.botY);
    ctx.lineTo(innerX, gf.botY);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.24)';
    ctx.lineWidth = 7;
    ctx.stroke();

    ctx.strokeStyle = strokeGrad;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('GROUP', labelX, gf.centerY - 16);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 35px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(gf.letter, labelX, gf.centerY + 14);
    ctx.restore();
  }

  // Layer 1: White / gold bracket connectors & circular junction nodes
  for (const c of BRACKET_GEOMETRY.connectors) {
    const m = tournament.matches[c.matchId];
    const isActive = Boolean(m && (m.winner || (m.slotA && m.slotB)));

    traceConnectorPath(ctx, c.d);
    if (c.bright || isActive) {
      ctx.save();
      ctx.strokeStyle = isActive ? '#F5C451' : '#FFFFFF';
      ctx.globalAlpha = c.bright ? 0.25 : 0.24;
      ctx.lineWidth = c.bright ? 6 : 4.5;
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = isActive ? '#FFE082' : '#FFFFFF';
    ctx.globalAlpha = isActive ? 1 : 0.96;
    ctx.lineWidth = c.bright ? 2.6 : 2;
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (c.nodeX !== undefined && c.nodeY !== undefined) {
      ctx.fillStyle = isActive ? '#FFE082' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(c.nodeX, c.nodeY, c.bright ? 5.2 : 3.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Layer 2: Top center official Lion Emblem + bilingual championship title
  drawLionLogoScreenBlended(ctx, logoImg, CANVAS_W / 2, 70, 104);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 8;
  ctx.font = '800 19px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('دوري أبطال رمضان', CANVAS_W / 2, 138);
  ctx.shadowBlur = 0;

  // Center diamond divider
  const divY = 156;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(CANVAS_W / 2 - 78, divY);
  ctx.lineTo(CANVAS_W / 2 - 8, divY);
  ctx.moveTo(CANVAS_W / 2 + 8, divY);
  ctx.lineTo(CANVAS_W / 2 + 78, divY);
  ctx.stroke();
  ctx.save();
  ctx.translate(CANVAS_W / 2, divY);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = '#FFFFFF';
  ctx.strokeRect(-3, -3, 6, 6);
  ctx.restore();

  ctx.direction = 'ltr';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.font = '700 9.5px "Cinzel", "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('RAMADAN CHAMPIONS LEAGUE', CANVAS_W / 2, 173);
  ctx.restore();

  // Layer 3: Bottom center matching Lion Emblem + Champion banner
  drawLionLogoScreenBlended(ctx, logoImg, CANVAS_W / 2, 792, 116);
  if (tournament.champion) {
    const champName = tournament.champion;
    const isArChamp = containsArabic(champName);
    const pillW = Math.min(256, Math.max(150, champName.length * 10 + 54));
    const pillH = 34;
    const pillX = CANVAS_W / 2 - pillW / 2;
    const pillY = 860;

    ctx.save();
    const goldGrad = ctx.createLinearGradient(0, pillY, 0, pillY + pillH);
    goldGrad.addColorStop(0, '#FFF3BA');
    goldGrad.addColorStop(0.5, '#F4C24D');
    goldGrad.addColorStop(1, '#C27D16');
    ctx.shadowColor = 'rgba(245, 196, 81, 0.55)';
    ctx.shadowBlur = 18;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = goldGrad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    drawCrownIcon(ctx, pillX + 20, pillY + pillH / 2, 14, '#5E3704');
    ctx.fillStyle = '#1A0D02';
    ctx.font = '800 13px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.direction = isArChamp ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = truncateTextToWidth(ctx, champName, pillW - 48);
    ctx.fillText(label, pillX + (pillW + 14) / 2, pillY + pillH / 2 + 0.5);
    ctx.restore();
  }

  // Layer 4: All 126 capsule plaques
  const getSlotText = (spec: PlaqueSpec): string => {
    const m = tournament.matches[spec.matchKey];
    if (!m) return '';
    return spec.side === 'A' ? m.slotA : m.slotB;
  };

  for (const spec of BRACKET_GEOMETRY.plaques) {
    const name = getSlotText(spec);
    const m = tournament.matches[spec.matchKey];
    const winner = Boolean(m && m.winner === spec.side && name);
    const isFinal = spec.round === 'FINAL';
    const isR64 = spec.round === 'R64';
    const awaiting =
      isR64 &&
      tournament.pendingMatchIndex === spec.matchIndex &&
      spec.side === 'B' &&
      !name &&
      Boolean(m?.slotA);
    const seatNumber = isR64 ? spec.matchIndex * 2 + (spec.side === 'A' ? 1 : 2) : null;
    const slotRank =
      spec.seatDomKey && rankBySeatKey && rankBySeatKey[spec.seatDomKey] !== undefined
        ? rankBySeatKey[spec.seatDomKey]
        : name && rankByName
          ? rankByName[normalizeNameKey(name)]
          : undefined;

    const topY = spec.y - spec.h / 2;
    const radius = spec.h / 2;

    ctx.save();
    drawRoundedRect(ctx, spec.x, topY, spec.w, spec.h, radius);
    if (winner) {
      const grad = ctx.createLinearGradient(0, topY, 0, topY + spec.h);
      grad.addColorStop(0, '#FFF3BA');
      grad.addColorStop(0.5, '#F4C24D');
      grad.addColorStop(1, '#C27D16');
      ctx.fillStyle = grad;
      ctx.shadowColor = 'rgba(245, 196, 81, 0.5)';
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#FFFFFF';
    } else if (name) {
      ctx.fillStyle = '#090B10';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
    } else if (awaiting) {
      ctx.fillStyle = '#171B26';
      ctx.fill();
      ctx.strokeStyle = '#FFE082';
    } else {
      ctx.fillStyle = '#040508';
      ctx.fill();
      ctx.strokeStyle = '#F8FAFC';
    }
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Inner layout calculations: optional compact RANK badge on left, crown on right if winner
    let padLeft = 6;
    let padRight = 6;

    if (slotRank !== undefined && slotRank >= 1 && slotRank <= 24) {
      const bx = spec.x + 4.5;
      const bh = Math.min(13.5, spec.h - 4.5);
      const bw = slotRank <= 8 ? 20 : 14;
      const by = spec.y - bh / 2;
      drawRoundedRect(ctx, bx, by, bw, bh, 4);
      if (slotRank <= 8) {
        const g1 = ctx.createLinearGradient(0, by, 0, by + bh);
        g1.addColorStop(0, '#FFF3BA');
        g1.addColorStop(0.5, '#F5C451');
        g1.addColorStop(1, '#B45309');
        ctx.fillStyle = g1;
        ctx.fill();
        drawCrownIcon(ctx, bx + 6.5, spec.y, 7, '#1A0D02');
        ctx.fillStyle = '#1A0D02';
        ctx.font = '900 8px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        ctx.fillText('1', bx + 14.5, spec.y + 0.4);
      } else if (slotRank <= 16) {
        const g2 = ctx.createLinearGradient(0, by, 0, by + bh);
        g2.addColorStop(0, '#F8FAFC');
        g2.addColorStop(0.5, '#CBD5E1');
        g2.addColorStop(1, '#64748B');
        ctx.fillStyle = g2;
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = '900 8px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        ctx.fillText('2', bx + bw / 2, spec.y + 0.4);
      } else {
        const g3 = ctx.createLinearGradient(0, by, 0, by + bh);
        g3.addColorStop(0, '#FED7AA');
        g3.addColorStop(0.5, '#EA580C');
        g3.addColorStop(1, '#7C2D12');
        ctx.fillStyle = g3;
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 8px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        ctx.fillText('3', bx + bw / 2, spec.y + 0.4);
      }
      padLeft = 4.5 + bw + 3;
    }

    if (winner) {
      const crownSize = isFinal ? 13 : 9;
      drawCrownIcon(ctx, spec.x + spec.w - 6 - crownSize / 2, spec.y, crownSize, '#5E3704');
      padRight = 6 + crownSize + 2;
    }

    const displayText =
      name || (awaiting ? `${vsLabel} ?` : seatNumber !== null ? formatWesternNumber(seatNumber) : '');
    if (displayText) {
      const isArabic = containsArabic(displayText);
      const fontSize = isFinal ? 13 : isR64 ? 9.8 : 10.5;
      ctx.font = `${isFinal ? 800 : 700} ${fontSize}px ${
        isArabic ? '"Cairo", system-ui, sans-serif' : '"Plus Jakarta Sans", system-ui, sans-serif'
      }`;
      ctx.fillStyle = winner
        ? '#1A0D02'
        : name
          ? '#FFFFFF'
          : awaiting
            ? '#FFE082'
            : 'rgba(255, 255, 255, 0.42)';
      ctx.direction = isArabic ? 'rtl' : 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const maxTextW = Math.max(12, spec.w - padLeft - padRight);
      const textCx = spec.x + padLeft + maxTextW / 2;
      const truncated = truncateTextToWidth(ctx, displayText, maxTextW);
      ctx.fillText(truncated, textCx, spec.y + 0.5);
    }

    ctx.restore();
  }

  // Export crisp PNG blob and trigger safe download inside iframe
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((result) => resolve(result), 'image/png', 1)
  );
  if (!blob) {
    throw new Error('Failed to encode bracket PNG');
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 5000);
}
