import { MathUtils } from "three";

export const ORBIT_K = 0.24;
export const BELT_INNER = 1.27;
export const BELT_OUTER = 2.45;
export const BELT_GAPS = [
  { center: 0.38, width: 0.035, depth: 0.45 },
  { center: 0.63, width: 0.02, depth: 0.30 },
] as const;

export function beltDensity(position: number) {
  let density = MathUtils.smoothstep(position, 0, 0.12)
    * (1 - MathUtils.smoothstep(position, 0.72, 1));

  for (const { center, width, depth } of BELT_GAPS) {
    density *= 1 - depth * Math.exp(-(((position - center) / width) ** 2));
  }
  return density;
}

export function rockSize(sample: number, min = 0.006, max = 0.13, slope = 1.55) {
  const range = 1 - (max / min) ** -slope;
  return min * (1 - sample * range) ** (-1 / slope);
}
