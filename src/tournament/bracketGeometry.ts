import type { SeatSide } from '../types';
import { makeMatchKey, makeSeatDomKey, type RoundKey } from './bracketEngine';

export const CANVAS_W = 1600;
export const CANVAS_H = 1010;
export const TOP_SLOT_Y = 192;
export const SLOT_STEP = 23;
export const GROUP_PITCH = 200;
export const R64_H = 19;

export const ROUND_ORDER: RoundKey[] = ['R64', 'R32', 'R16', 'QF', 'SF', 'FINAL'];
export const ROUND_MATCH_COUNTS: Record<RoundKey, number> = {
  R64: 32,
  R32: 16,
  R16: 8,
  QF: 4,
  SF: 2,
  FINAL: 1,
};

export interface PlaqueSpec {
  id: string;
  matchKey: string;
  round: RoundKey;
  matchIndex: number;
  side: SeatSide;
  x: number;
  y: number;
  w: number;
  h: number;
  wing: 'left' | 'right' | 'center';
  seatDomKey?: string;
}

export interface ConnectorPath {
  id: string;
  matchId: string;
  d: string;
  nodeX?: number;
  nodeY?: number;
  bright?: boolean;
}

export interface GroupFrameSpec {
  letter: string;
  wing: 'left' | 'right';
  topY: number;
  botY: number;
  centerY: number;
}

export const GROUP_FRAMES: GroupFrameSpec[] = Array.from({ length: 8 }, (_, idx) => {
  const wing = idx < 4 ? 'left' : 'right';
  const groupInWing = idx % 4;
  const firstCenter = TOP_SLOT_Y + groupInWing * GROUP_PITCH;
  const lastCenter = firstCenter + 7 * SLOT_STEP;
  const topY = firstCenter - R64_H / 2 - 5;
  const botY = lastCenter + R64_H / 2 + 5;
  return {
    letter: String.fromCharCode(65 + idx),
    wing,
    topY,
    botY,
    centerY: (topY + botY) / 2,
  };
});

export const LEFT_X: Record<Exclude<RoundKey, 'FINAL'>, { x: number; w: number; h: number }> = {
  R64: { x: 84, w: 114, h: R64_H },
  R32: { x: 222, w: 96, h: 23 },
  R16: { x: 342, w: 88, h: 26 },
  QF: { x: 454, w: 84, h: 28 },
  SF: { x: 562, w: 82, h: 30 },
};

export const FINAL_LEFT = { x: 636, y: 572.5, w: 146, h: 42 };
export const FINAL_RIGHT = { x: 818, y: 572.5, w: 146, h: 42 };

export const BRACKET_GEOMETRY = (() => {
  const plaques: PlaqueSpec[] = [];
  const connectors: ConnectorPath[] = [];

  (['left', 'right'] as const).forEach((wing) => {
    const isLeft = wing === 'left';
    const xFor = (round: Exclude<RoundKey, 'FINAL'>) => {
      const cfg = LEFT_X[round];
      return isLeft ? cfg.x : CANVAS_W - cfg.x - cfg.w;
    };

    const rounds: Exclude<RoundKey, 'FINAL'>[] = ['R64', 'R32', 'R16', 'QF', 'SF'];
    const halfCounts: Record<Exclude<RoundKey, 'FINAL'>, number> = {
      R64: 16,
      R32: 8,
      R16: 4,
      QF: 2,
      SF: 1,
    };

    const roundMatchCenters: Record<Exclude<RoundKey, 'FINAL'>, number[]> = {
      R64: [],
      R32: [],
      R16: [],
      QF: [],
      SF: [],
    };

    rounds.forEach((round, rIdx) => {
      const half = halfCounts[round];
      const offset = isLeft ? 0 : half;
      const cfg = LEFT_X[round];
      const colX = xFor(round);

      for (let local = 0; local < half; local++) {
        const matchIndex = offset + local;
        const matchKey = makeMatchKey(round, matchIndex);

        let yA: number;
        let yB: number;

        if (round === 'R64') {
          const groupInWing = Math.floor(local / 4);
          const matchInGroup = local % 4;
          const groupOrigin = TOP_SLOT_Y + groupInWing * GROUP_PITCH;
          yA = groupOrigin + matchInGroup * 2 * SLOT_STEP;
          yB = groupOrigin + (matchInGroup * 2 + 1) * SLOT_STEP;
        } else {
          const prevRound = rounds[rIdx - 1];
          const prevCenters = roundMatchCenters[prevRound];
          yA = prevCenters[local * 2];
          yB = prevCenters[local * 2 + 1];
        }

        const midY = (yA + yB) / 2;
        roundMatchCenters[round].push(midY);

        plaques.push({
          id: `${matchKey}_A`,
          matchKey,
          round,
          matchIndex,
          side: 'A',
          x: colX,
          y: yA,
          w: cfg.w,
          h: cfg.h,
          wing,
          seatDomKey: round === 'R64' ? makeSeatDomKey(matchIndex, 'A') : undefined,
        });

        plaques.push({
          id: `${matchKey}_B`,
          matchKey,
          round,
          matchIndex,
          side: 'B',
          x: colX,
          y: yB,
          w: cfg.w,
          h: cfg.h,
          wing,
          seatDomKey: round === 'R64' ? makeSeatDomKey(matchIndex, 'B') : undefined,
        });

        const edgeX = isLeft ? colX + cfg.w : colX;

        if (rIdx < rounds.length - 1) {
          const nextRound = rounds[rIdx + 1];
          const nextX = xFor(nextRound);
          const nextEdgeX = isLeft ? nextX : nextX + LEFT_X[nextRound].w;
          const midX = (edgeX + nextEdgeX) / 2;

          connectors.push({
            id: `conn_${matchKey}`,
            matchId: matchKey,
            d: `M ${edgeX} ${yA} H ${midX} V ${yB} H ${edgeX} M ${midX} ${midY} H ${nextEdgeX}`,
            nodeX: midX,
            nodeY: midY,
          });
        } else {
          const finalBox = isLeft ? FINAL_LEFT : FINAL_RIGHT;
          const joinX = finalBox.x + finalBox.w / 2;
          connectors.push({
            id: `conn_${matchKey}_upper`,
            matchId: matchKey,
            d: `M ${edgeX} ${yA} H ${joinX} V ${finalBox.y - finalBox.h / 2}`,
            nodeX: edgeX,
            nodeY: yA,
          });
          connectors.push({
            id: `conn_${matchKey}_lower`,
            matchId: matchKey,
            d: `M ${edgeX} ${yB} H ${joinX} V ${finalBox.y + finalBox.h / 2}`,
            nodeX: edgeX,
            nodeY: yB,
          });
        }
      }
    });
  });

  plaques.push({
    id: 'FINAL_0_A',
    matchKey: 'FINAL_0',
    round: 'FINAL',
    matchIndex: 0,
    side: 'A',
    x: FINAL_LEFT.x,
    y: FINAL_LEFT.y,
    w: FINAL_LEFT.w,
    h: FINAL_LEFT.h,
    wing: 'center',
  });

  plaques.push({
    id: 'FINAL_0_B',
    matchKey: 'FINAL_0',
    round: 'FINAL',
    matchIndex: 0,
    side: 'B',
    x: FINAL_RIGHT.x,
    y: FINAL_RIGHT.y,
    w: FINAL_RIGHT.w,
    h: FINAL_RIGHT.h,
    wing: 'center',
  });

  const bridgeLeftX = FINAL_LEFT.x + FINAL_LEFT.w;
  const bridgeRightX = FINAL_RIGHT.x;
  const centerX = CANVAS_W / 2;
  const bridgeY = FINAL_LEFT.y;
  connectors.push({
    id: 'conn_FINAL_0',
    matchId: 'FINAL_0',
    d: `M ${bridgeLeftX} ${bridgeY} H ${bridgeRightX} M ${centerX} ${bridgeY} V 724`,
    nodeX: centerX,
    nodeY: bridgeY,
    bright: true,
  });

  return { plaques, connectors };
})();
