export type StampGeometry = {
  lo: number;
  hi: number;
  teeth: number;
  notchChord: number;
  notchDepth: number;
  bumpHeight: number;
  squareCorners: boolean;
  frame: number;
  windowRadius: number;
  starR: number;
  starRi: number;
  starRound: number;
  starCy: number;
  tilt: number;
};
export const STAMP_DEFAULTS: StampGeometry;
export function outerPath(g?: StampGeometry): string;
export function windowPath(g?: StampGeometry): string;
export function starPoints(g?: StampGeometry): string;
export function stampPaths(g?: StampGeometry): {
  tilt: number;
  outer: string;
  window: string;
  star: string;
  starRound: number;
};
