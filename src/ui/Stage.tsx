import { motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { productById } from '../engine/catalog';
import type { Fields } from '../engine/parse';
import { MODELS } from '../three/furniture';
import type { Pad, Studio } from '../three/studio';
import { photo, studioColor } from './bits';

/** undefined: ещё грузится, null: видеокарта недоступна, остаётся готовая картинка */
let ready: Studio | null | undefined;
let loading: Promise<void> | undefined;
export const loadStudio = () => (loading ??= import('../three/studio').then((m) => m.openStudio()).then((x) => { ready = x; }, () => { ready = null; }));

/**
 * Сцена с предметом. Пока трёхмерная часть грузится, на том же месте стоит снимок с той же точки съёмки.
 * pad говорит, сколько места по краям занято карточками.
 */
export function Stage({ f, progress, pad, className = '', children }: { f: Fields; progress?: number; pad?: Partial<Pad>; className?: string; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const [studio, setStudio] = useState(ready);
  const { t = 24, r = 24, b = 24, l = 24 } = pad ?? {};
  const id = f.product;
  const color = id ? productById(id).color : '#e4e4ea';
  // Прежний цвет лежит под новым, пока тот разливается
  const [base, setBase] = useState({ color, paint: studioColor(id) });

  useEffect(() => {
    if (ready !== undefined) return;
    let on = true;
    void loadStudio().then(() => on && setStudio(ready));
    return () => { on = false; };
  }, []);
  useLayoutEffect(() => {
    const el = host.current;
    if (!studio || !el || !id) return;
    studio.show({ id, material: f.material, size: f.size, qty: f.qty, progress });
  }, [studio, id, f.material, f.size, f.qty, progress]);
  const has = !!id;
  useLayoutEffect(() => {
    const el = host.current;
    if (!studio || !el || !has) return;
    studio.attach(el, { t, r, b, l }, (labels) => {
      const box = tags.current;
      if (!box) return;
      [...box.children].forEach((x, i) => {
        const s = x as HTMLElement;
        const v = labels[i];
        s.style.opacity = v ? '1' : '0';
        if (!v) return;
        if (s.textContent !== v.text) s.textContent = v.text;
        s.style.transform = `translate(${v.x}px, ${v.y}px) translate(-50%, -50%)`;
      });
    });
    return () => studio.detach(el);
    // отступы меняются отдельно, без перестановки холста
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio, has]);
  useLayoutEffect(() => studio?.setPad({ t, r, b, l }), [studio, t, r, b, l]);

  return (
    <div className={`stage ${id && productById(id).dark ? 'is-dark' : ''} ${className}`} style={{ background: base.paint }}>
      {base.color !== color && <motion.i key={color} className="stage-flood" style={{ background: studioColor(id) }} onAnimationComplete={() => setBase({ color, paint: studioColor(id) })} initial={{ clipPath: 'circle(0% at 50% 62%)' }} animate={{ clipPath: 'circle(120% at 50% 62%)' }} transition={{ duration: 0.75, ease: [0.6, 0, 0.2, 1] }} />}
      {id ? (
        <>
          {!studio && <div className="stage-photo" style={{ inset: `${t}px ${r}px ${b}px ${l}px` }}><img style={{ '--s': `min(${100 / MODELS[id].fill[0]}cqw, ${100 / MODELS[id].fill[1]}cqh)` } as React.CSSProperties} src={photo(id, f.material, true)} alt={productById(id).title} /></div>}
          <div ref={host} className="stage-host" role="img" aria-label={`${productById(id).title}, можно повернуть`} />
          <div ref={tags} className="stage-tags" aria-hidden="true"><span /><span /></div>
        </>
      ) : <p className="stage-none">Изделие пока не названо</p>}
      {children}
    </div>
  );
}
