import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../engine/catalog';
import { parse } from '../engine/parse';
import { arrange, measure, MODELS } from './furniture';

describe('мебель по словам клиента', () => {
  it('размер из письма становится размером предмета', () => {
    const f = parse('Обеденный стол 240 на 110 из ореха', Date.now()).fields;
    expect(measure('table', f.size)).toEqual({ dims: [2.4, 1.1, 0.75], sides: [{ side: 'w', text: '240\u00a0см' }, { side: 'd', text: '110\u00a0см' }] });
    expect(measure('shelf', '120 × 200 см').dims).toEqual([1.2, 0.36, 2]);
    expect(measure('table', '1800 × 900 мм').dims).toEqual([1.8, 0.9, 0.75]);
    expect(measure('table', '1,8 × 0,9 м').dims).toEqual([1.8, 0.9, 0.75]);
  });
  it('нелепый размер не ломает картинку, подпись остаётся как у клиента', () => {
    const m = measure('table', '9000 × 5 см');
    expect(m.dims).toEqual([3.2, 0.6, 0.75]);
    expect(m.sides[0].text).toBe('9000\u00a0см');
  });
  it('без размера берётся обычный, линий нет', () => expect(measure('bed')).toEqual({ dims: MODELS.bed.dims, sides: [] }));
  it('каждое изделие собирается при любых размерах без пустых деталей', () => {
    for (const { id } of PRODUCTS) for (const size of [undefined, '1 × 1 см', '180 × 90 см', '900 × 900 см']) {
      for (const p of MODELS[id].build(measure(id, size).dims)) {
        const n = p.k === 'box' ? p.s : p.k === 'cyl' ? [p.r, p.h] : p.k === 'rod' ? [p.r, Math.hypot(...p.a.map((v, i) => v - p.b[i]))] : [p.r, p.t];
        expect(n.every((v) => v > 0.001 && Number.isFinite(v)), `${id} ${size} ${JSON.stringify(p)}`).toBe(true);
      }
    }
  });
  it('несколько предметов не пересекаются', () => {
    for (let n = 1; n <= 9; n++) {
      const at = arrange(n, [1, 0.8, 1]);
      expect(at).toHaveLength(Math.min(6, n));
      at.forEach((a, i) => at.slice(i + 1).forEach((b) => expect(Math.abs(a[0] - b[0]) >= 1 || Math.abs(a[1] - b[1]) >= 0.8).toBe(true)));
    }
  });
});
