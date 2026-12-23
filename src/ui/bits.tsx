import { animate, motion, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { productById, type ProductId } from '../engine/catalog';
import { itemDetails, itemTitle } from '../engine/crm';
import { date, rub } from '../engine/format';
import { parse, type Fields, type Kind } from '../engine/parse';
import armchairW from '../assets/armchair-w.webp';
import bedW from '../assets/bed-w.webp';
import benchW from '../assets/bench-w.webp';
import deskW from '../assets/desk-w.webp';
import dresserW from '../assets/dresser-w.webp';
import shelfW from '../assets/shelf-w.webp';
import stoolW from '../assets/stool-w.webp';
import tableW from '../assets/table-w.webp';
import armchair from '../assets/armchair.webp';
import armchairS from '../assets/armchair-s.webp';
import bed from '../assets/bed.webp';
import bedS from '../assets/bed-s.webp';
import bench from '../assets/bench.webp';
import benchS from '../assets/bench-s.webp';
import desk from '../assets/desk.webp';
import deskS from '../assets/desk-s.webp';
import dresser from '../assets/dresser.webp';
import dresserS from '../assets/dresser-s.webp';
import shelf from '../assets/shelf.webp';
import shelfS from '../assets/shelf-s.webp';
import stool from '../assets/stool.webp';
import stoolS from '../assets/stool-s.webp';
import table from '../assets/table.webp';
import tableS from '../assets/table-s.webp';

export const PIC: Record<ProductId, [string, string]> = {
  table: [table, tableS], desk: [desk, deskS], shelf: [shelf, shelfS], armchair: [armchair, armchairS],
  dresser: [dresser, dresserS], bench: [bench, benchS], bed: [bed, bedS], stool: [stool, stoolS],
};

export function Pic({ id, big, className = '' }: { id?: ProductId; big?: boolean; className?: string }) {
  if (!id) return <span className={`pic pic-none ${className}`} aria-hidden="true">?</span>;
  return <img className={`pic ${className}`} style={{ background: productById(id).color }} src={PIC[id][big ? 0 : 1]} alt="" draggable={false} decoding="async" />;
}

const WIDE: Record<ProductId, string> = { table: tableW, desk: deskW, shelf: shelfW, armchair: armchairW, dresser: dresserW, bench: benchW, bed: bedW, stool: stoolW };
/** Широкая полоса: изделие целиком посередине, фон продолжен в обе стороны. На телефоне карточке нужен квадрат. */
export function Strip({ id, square }: { id?: ProductId; square?: boolean }) {
  if (!id) return <Pic />;
  return <picture>{square && <source media="(max-width: 899px)" srcSet={PIC[id][1]} />}<img className="pic" style={{ background: productById(id).color }} src={WIDE[id]} alt="" draggable={false} decoding="async" /></picture>;
}

const PATHS = {
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16.2 16.2 21 21',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  warn: 'M12 8v5M12 16.6v.1M12 3.5 2.8 19.5h18.4L12 3.5Z',
  down: 'M12 4v12M6.5 11 12 16.5 17.5 11M5 20h14',
  play: 'M8 5.5v13l10.5-6.5L8 5.5Z',
  pause: 'M8.5 6v12M15.5 6v12',
  clock: 'M12 7v5l3.2 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z',
  board: 'M4 5h4.5v14H4zM10 5h4.500v9H10zM16 5h4v11.500h-4z',
  list: 'M8.5 6H20M8.5 12H20M8.5 18H20M4 6h.1M4 12h.1M4 18h.1',
  inbox: 'M4 13.5 6.5 5h11L20 13.500V19H4v-5.500ZM4 13.500h4.500l1.2 2.200h4.600l1.2-2.200H20',
  book: 'M12 6.500C10 5 7 4.7 4 5v13.500c3-.3 6 0 8 1.5 2-1.5 5-1.8 8-1.500V5c-3-.3-6 0-8 1.500ZM12 6.500V20',
  chart: 'M5 20v-7M12 20V5M19 20v-10',
  flow: 'M7 6.500h7.500a3.5 3.5 0 0 1 0 7h-5a3.5 3.5 0 0 0 0 7H17M5 4.500v4M19 18.500v4',
  star: 'M12 4l2.4 5 5.5.7-4 3.8 1 5.5-4.9-2.700L7.1 19l1-5.5-4-3.8 5.5-.7L12 4Z',
  edit: 'M4.5 19.500l1-4.200L16 4.800l3.2 3.200L8.7 18.500l-4.2 1Z',
  retry: 'M19 8.500A8 8 0 1 0 20 13M19.5 4v4.800h-4.8',
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

export const KIND_TITLE: Record<Kind, string> = {
  product: 'Изделие', material: 'Материал', size: 'Размер', budget: 'Бюджет', deadline: 'Срок', name: 'Имя', contact: 'Контакт',
};

/** Текст клиента с маркерами. У каждого маркера тот же цвет, что у поля заявки. */
export function Marked({ text, at, hot, onHot, instant }: { text: string; at: number; hot?: Kind | null; onHot?: (k: Kind | null) => void; instant?: boolean }) {
  const { marks } = useMemo(() => parse(text, at), [text, at]);
  const out: ReactNode[] = [];
  let pos = 0;
  marks.forEach((m, i) => {
    if (m.start > pos) out.push(text.slice(pos, m.start));
    out.push(
      <mark key={m.start} data-kind={m.kind} className={`${hot === m.kind ? 'hot' : ''} ${instant ? 'still' : ''}`} style={{ animationDelay: `${i * 70}ms` }} onPointerEnter={() => onHot?.(m.kind)} onPointerLeave={() => onHot?.(null)}>
        {text.slice(m.start, m.end)}
      </mark>,
    );
    pos = m.end;
  });
  out.push(text.slice(pos));
  return <>{out}</>;
}

export function fieldText(f: Fields, k: Kind, now: number): string | undefined {
  switch (k) {
    case 'product': return f.product && itemTitle(f);
    case 'material': return f.material && itemDetails({ material: f.material });
    case 'size': return f.size;
    case 'budget': return f.budget === undefined ? undefined : rub(f.budget);
    case 'deadline': return f.deadline === undefined ? undefined : date(f.deadline, now);
    case 'name': return f.name;
    case 'contact': return f.contact;
  }
}

/** Слова из сообщения перелетают в поля заявки. Ничего не перехватывает, только украшает уже готовый результат. */
export function fly(root: HTMLElement, only?: Kind[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll<HTMLElement>('mark[data-kind]').forEach((from, i) => {
    if (only && !only.includes(from.dataset.kind as Kind)) return;
    const to = root.querySelector<HTMLElement>(`[data-field="${from.dataset.kind}"]`);
    if (!to) return;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    if (!a.width || !b.width || a.bottom < 0 || a.top > innerHeight) return;
    const ghost = document.createElement('span');
    ghost.className = 'ghost';
    ghost.dataset.kind = from.dataset.kind;
    ghost.textContent = from.textContent;
    ghost.style.left = `${a.left}px`;
    ghost.style.top = `${a.top}px`;
    document.body.append(ghost);
    const dx = b.left - a.left;
    const dy = b.top - a.top;
    const lift = Math.min(90, 30 + Math.abs(dx) * 0.08);
    const move = ghost.animate(
      [
        { transform: 'translate(0,0) rotate(0)', opacity: 1, offset: 0 },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.35 - lift}px) rotate(${dx > 0 ? 3 : -3}deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px) rotate(0)`, opacity: 0.15, offset: 1 },
      ],
      { duration: 720, delay: 160 + i * 80, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'both' },
    );
    to.animate([{ opacity: 0 }, { opacity: 0, offset: 0.85 }, { opacity: 1 }], { duration: 860, delay: 100 + i * 80, fill: 'backwards' });
    move.onfinish = () => ghost.remove();
    move.oncancel = () => ghost.remove();
  });
}

/** Число плавно догоняет новое значение. */
export function Roll({ value, format }: { value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  const calm = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || prev.current === value) return;
    const from = prev.current;
    prev.current = value;
    if (calm) {
      el.textContent = format(value);
      return;
    }
    const c = animate(from, value, { duration: 0.6, ease: [0.2, 0.7, 0.2, 1], onUpdate: (v) => (el.textContent = format(v)) });
    return () => {
      c.stop();
      el.textContent = format(value);
    };
  }, [value, format, calm]);
  // React не трогает текст при перерисовке: им управляет анимация
  const [first] = useState(() => format(value));
  return <span ref={ref} className="num">{first}</span>;
}

export const Button = ({ kind = 'plain', icon, children, ...p }: { kind?: 'main' | 'plain' | 'quiet'; icon?: IconName } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...p} className={`btn btn-${kind} ${p.className ?? ''}`}>
    {icon && <Icon name={icon} size={18} />}
    {children}
  </button>
);

export const Rise = ({ children, className }: { children: ReactNode; className?: string }) => (
  <motion.div className={className} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.7, 0.2, 1] }}>
    {children}
  </motion.div>
);
