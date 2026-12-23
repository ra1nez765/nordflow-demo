import type { ProductId } from '../engine/catalog';

/** Из чего сделана деталь. woodX и woodZ отличаются только направлением волокон. */
export type Mat = 'woodX' | 'woodZ' | 'steel' | 'white' | 'cream' | 'red' | 'yellow' | 'blue' | 'green' | 'fabric' | 'greenFabric' | 'blueFabric' | 'whiteFabric';
type V3 = [number, number, number];
export type Part =
  | { k: 'box'; c: V3; s: V3; r: number; m: Mat; rot?: V3; soft?: boolean }
  | { k: 'cyl'; c: V3; r: number; r2?: number; h: number; m: Mat; rot?: V3; round?: number }
  | { k: 'rod'; a: V3; b: V3; r: number; r2?: number; m: Mat }
  | { k: 'ring'; c: V3; r: number; t: number; m: Mat };

/** Размеры в метрах: ширина, глубина, высота. */
export type Dims = V3;
export interface Model {
  dims: Dims;
  /** Какие стороны клиент обычно называет: по ним рисуются размерные линии. */
  named: ('w' | 'd' | 'h')[];
  /** Точка, на которую смотрит камера, доля высоты и расстояние */
  aim: number;
  dist: number;
  /** Какую долю квадратного кадра занимает предмет по ширине и высоте: по ней он заполняет место на экране */
  fill: [number, number];
  az: number;
  el: number;
  build: (d: Dims) => Part[];
}

const box = (c: V3, s: V3, m: Mat, r = 0.008, rot?: V3): Part => ({ k: 'box', c, s, r, m, rot });
const cushion = (c: V3, s: V3, m: Mat, r: number, rot?: V3): Part => ({ k: 'box', c, s, r, m, rot, soft: true });
const cyl = (c: V3, r: number, h: number, m: Mat, r2 = r, round = 0.01, rot?: V3): Part => ({ k: 'cyl', c, r, r2, h, m, round, rot });
const rod = (a: V3, b: V3, r: number, m: Mat, r2 = r): Part => ({ k: 'rod', a, b, r, r2, m });
const each = <T,>(list: T[], f: (x: T) => Part | Part[]) => list.flatMap(f);
const S = [-1, 1];

/** Детали перечислены в порядке сборки: сначала каркас, потом верх и то, что стоит сверху. Ось Z смотрит вверх. */
export const MODELS: Record<ProductId, Model> = {
  table: {
    dims: [1.9, 0.92, 0.75], named: ['w', 'd'], aim: 0.56, fill: [0.92, 0.66], dist: 3.5, az: -32, el: 17,
    build: ([w, d, h]) => [
      ...each(S, (x) => each(S, (y) => rod([x * (w / 2 - 0.11), y * (d / 2 - 0.07), 0], [x * (w / 2 - 0.23), y * (d / 2 - 0.13), h - 0.04], 0.02, 'woodZ', 0.034))),
      ...each(S, (y) => box([0, y * (d / 2 - 0.13), h - 0.08], [w - 0.4, 0.03, 0.07], 'woodX')),
      box([0, 0, h - 0.0225], [w, d, 0.045], 'woodX', 0.016),
      cyl([w * 0.184, 0.05, h + 0.1], 0.075, 0.2, 'white', 0.045, 0.02),
    ],
  },
  desk: {
    dims: [1.5, 0.7, 0.75], named: ['w', 'd'], aim: 0.73, fill: [0.86, 0.8], dist: 3.15, az: -28, el: 15,
    build: ([w, d, h]) => [
      ...each(S, (x) => [
        rod([x * (w / 2 - 0.07), -(d / 2 - 0.05), 0], [x * (w / 2 - 0.07), -(d / 2 - 0.05), h - 0.04], 0.016, 'steel'),
        rod([x * (w / 2 - 0.07), d / 2 - 0.05, 0], [x * (w / 2 - 0.07), d / 2 - 0.05, h - 0.04], 0.016, 'steel'),
        rod([x * (w / 2 - 0.07), -(d / 2 - 0.05), 0.016], [x * (w / 2 - 0.07), d / 2 - 0.05, 0.016], 0.016, 'steel'),
      ]),
      box([w / 2 - 0.33, 0.02, h - 0.13], [0.56, d - 0.1, 0.16], 'cream', 0.01),
      box([w / 2 - 0.33, -(d / 2 - 0.065), h - 0.13], [0.2, 0.02, 0.016], 'steel', 0.004),
      box([0, 0, h - 0.02], [w, d, 0.04], 'woodX', 0.012),
      cyl([-w * 0.3, 0.12, h + 0.015], 0.09, 0.025, 'yellow', 0.09, 0.008),
      rod([-w * 0.3, 0.12, h + 0.02], [-w * 0.3, 0.12, h + 0.35], 0.01, 'yellow'),
      cyl([-w * 0.3, 0.12, h + 0.39], 0.15, 0.15, 'yellow', 0.07, 0.01),
      box([w * 0.233, 0.1, h + 0.015], [0.26, 0.19, 0.03], 'red', 0.004, [0, 0, 0.2]),
      box([w * 0.233, 0.1, h + 0.042], [0.23, 0.17, 0.024], 'cream', 0.004, [0, 0, -0.1]),
    ],
  },
  shelf: {
    dims: [1.2, 0.36, 1.98], named: ['w', 'h'], aim: 0.5, fill: [0.56, 1], dist: 4.15, az: -30, el: 10,
    build: ([w, d, h]) => {
      const z = [0, 1, 2, 3, 4].map((i) => 0.12 + (i * (h - 0.22)) / 4);
      const books: Mat[] = ['red', 'cream', 'blue', 'yellow', 'cream', 'green', 'red'];
      return [
        ...each(S, (x) => each(S, (y) => rod([x * (w / 2 - 0.05), y * (d / 2 - 0.03), 0], [x * (w / 2 - 0.05), y * (d / 2 - 0.03), h], 0.014, 'steel'))),
        ...z.map((v) => box([0, 0, v], [w, d, 0.036], 'woodX')),
        ...books.map((m, i) => { const t = 0.24 + 0.05 * ((i * 7) % 3); return box([-w * 0.4 + i * 0.056, 0, z[2] + 0.018 + t / 2], [0.05, 0.22, t], m, 0.004); }),
        cyl([w * 0.233, 0, z[1] + 0.1], 0.1, 0.16, 'white', 0.1, 0.04),
        cyl([-w * 0.21, 0, z[3] + 0.08], 0.075, 0.13, 'blue', 0.1, 0.02),
        box([w * 0.183, 0, z[3] + 0.11], [0.36, 0.24, 0.18], 'woodX', 0.012),
        box([-w * 0.25, 0, z[0] + 0.11], [0.4, 0.28, 0.18], 'green', 0.012),
      ];
    },
  },
  armchair: {
    dims: [0.97, 0.86, 1.03], named: [], aim: 0.485, fill: [0.8, 0.88], dist: 2.75, az: -34, el: 16,
    build: ([w]) => {
      const k = w / 0.97;
      return [
        ...each(S, (x) => each([-0.3, 0.3], (y) => rod([x * 0.41 * k, y * 1.12, 0], [x * 0.36 * k, y, 0.34], 0.016, 'woodZ', 0.026))),
        cushion([0, -0.02, 0.42], [0.7 * k, 0.72, 0.2], 'fabric', 0.085),
        cushion([0, 0.34, 0.72], [0.7 * k, 0.2, 0.62], 'fabric', 0.09, [-0.2, 0, 0]),
        ...each(S, (x) => cushion([x * 0.41 * k, 0, 0.5], [0.15, 0.76, 0.4], 'fabric', 0.07)),
      ];
    },
  },
  dresser: {
    dims: [1.5, 0.46, 0.81], named: ['w'], aim: 0.62, fill: [0.88, 0.76], dist: 2.95, az: -28, el: 13,
    build: ([w, d, h]) => {
      const cell = (w - 0.045) / 3;
      const tall = h - 0.19;
      return [
        ...each([-1, 1], (x) => each([-0.15, 0.15], (y) => rod([x * (w / 2 - 0.1), y * 1.15, 0], [x * (w / 2 - 0.13), y, 0.2], 0.015, 'woodZ', 0.024))),
        box([0, 0, 0.19 + tall / 2], [w, d, tall], 'woodX', 0.014),
        ...each([0, 1], (r) => each([-1, 0, 1], (c) => {
          const z = 0.19 + tall * (0.266 + r * 0.468);
          return [box([c * cell, -(d / 2 + 0.002), z], [cell - 0.02, 0.02, tall * 0.436], 'cream'), cyl([c * cell, -(d / 2 + 0.025), z], 0.02, 0.03, 'woodX', 0.02, 0.005, [Math.PI / 2, 0, 0])];
        })),
        cyl([-w * 0.28, 0, h + 0.1], 0.09, 0.2, 'red', 0.05, 0.02),
        cyl([w * 0.2, 0, h + 0.02], 0.13, 0.05, 'yellow', 0.17, 0.015),
      ];
    },
  },
  bench: {
    dims: [1.4, 0.38, 0.465], named: ['w', 'd'], aim: 0.58, fill: [0.92, 0.7], dist: 2.55, az: -30, el: 18,
    build: ([w, d, h]) => [
      ...each(S, (x) => box([x * (w / 2 - 0.2), 0, (h - 0.045) / 2], [0.05, d - 0.06, h - 0.045], 'woodZ', 0.012)),
      box([0, 0, 0.17], [w - 0.42, 0.05, 0.06], 'woodX', 0.01),
      box([0, 0, h - 0.025], [w, d, 0.05], 'woodX', 0.018),
      cushion([-w * 0.214, 0, h + 0.04], [w * 0.443, d - 0.02, 0.08], 'greenFabric', 0.035),
    ],
  },
  bed: {
    dims: [1.6, 2, 1], named: ['w', 'd'], aim: 0.35, fill: [1, 0.8], dist: 4.3, az: -36, el: 24,
    build: ([w, d]) => [
      ...each(S, (x) => each([-0.92, 0.95], (y) => rod([x * (w / 2 - 0.05), y * (d / 2), 0], [x * (w / 2 - 0.05), y * (d / 2), 0.22], 0.026, 'woodZ', 0.036))),
      box([0, 0, 0.26], [w + 0.1, d + 0.1, 0.12], 'woodX', 0.02),
      box([0, d / 2 + 0.05, 0.6], [w + 0.14, 0.06, 0.8], 'woodX', 0.02),
      cushion([0, -0.02, 0.41], [w, d - 0.02, 0.22], 'whiteFabric', 0.08),
      cushion([0, -d * 0.21, 0.5], [w + 0.08, d * 0.6, 0.11], 'blueFabric', 0.045),
      ...(w < 1.2 ? [0] : S).map((x) => cushion([x * w * 0.25, d / 2 - 0.32, 0.59], [Math.min(0.68, w * 0.44), 0.42, 0.16], 'whiteFabric', 0.075, [0.25, 0, 0])),
    ],
  },
  stool: {
    dims: [0.4, 0.4, 0.645], named: [], aim: 0.51, fill: [0.66, 0.94], dist: 1.75, az: -28, el: 17,
    build: ([w, , h]) => {
      const k = w / 0.4;
      return [
        ...[0, 1, 2, 3].map((i) => { const a = Math.PI / 4 + (i * Math.PI) / 2; const [c, s] = [Math.cos(a) * k, Math.sin(a) * k]; return rod([c * 0.22, s * 0.22, 0], [c * 0.13, s * 0.13, h - 0.045], 0.014, 'woodZ', 0.02); }),
        { k: 'ring', c: [0, 0, 0.23], r: 0.187 * k, t: 0.008, m: 'steel' } as Part,
        cyl([0, 0, h - 0.025], 0.2 * k, 0.05, 'woodX', 0.2 * k, 0.018),
      ];
    },
  },
};

/** Рамки, в которых мастерская действительно сделает вещь. За ними картинка не растёт, а подпись остаётся как у клиента. */
const LIMIT: Record<ProductId, [min: Dims, max: Dims]> = {
  table: [[0.8, 0.6, 0.75], [3.2, 1.3, 0.75]], desk: [[0.9, 0.5, 0.75], [2.4, 1, 0.75]], shelf: [[0.6, 0.36, 0.9], [2.4, 0.36, 2.6]],
  armchair: [[0.97, 0.86, 1.03], [0.97, 0.86, 1.03]], dresser: [[0.9, 0.46, 0.81], [2.2, 0.46, 0.81]], bench: [[0.8, 0.3, 0.465], [2.4, 0.5, 0.465]],
  bed: [[0.8, 1.8, 1], [2, 2.2, 1]], stool: [[0.4, 0.4, 0.645], [0.4, 0.4, 0.645]],
};

export interface Side { side: 'w' | 'd' | 'h'; text: string }
/** Размер из письма («180 × 90 см») превращается в пропорции предмета и подписи к размерным линиям. */
export function measure(id: ProductId, size?: string): { dims: Dims; sides: Side[] } {
  const model = MODELS[id];
  const dims = [...model.dims] as Dims;
  const nums = size?.match(/\d+(?:[.,]\d+)?/g);
  if (!nums || !model.named.length) return { dims, sides: [] };
  const unit = /мм/.test(size!) ? 'мм' : /см/.test(size!) ? 'см' : 'м';
  const k = { мм: 0.001, см: 0.01, м: 1 }[unit];
  const sides: Side[] = [];
  model.named.slice(0, nums.length).forEach((side, i) => {
    const axis = { w: 0, d: 1, h: 2 }[side];
    const v = parseFloat(nums[i].replace(',', '.')) * k;
    dims[axis] = Math.min(LIMIT[id][1][axis], Math.max(LIMIT[id][0][axis], v));
    sides.push({ side, text: `${nums[i]}\u00a0${unit}` });
  });
  return { dims, sides };
}

/** Сколько предметов показать и как их расставить. Больше шести на картинке уже не посчитать глазами. */
export function arrange(n: number, [w, d]: Dims): [x: number, y: number][] {
  const count = Math.min(6, Math.max(1, Math.round(n)));
  if (count === 1) return [[0, 0]];
  const cols = count <= 3 ? count : Math.ceil(count / 2);
  const rows = Math.ceil(count / cols);
  const [gx, gy] = [w + Math.max(0.22, w * 0.22), d + Math.max(0.35, d * 0.55)];
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? count - cols * (rows - 1) : cols;
    return [((i % cols) - (inRow - 1) / 2) * gx, (row - (rows - 1) / 2) * gy];
  });
}
