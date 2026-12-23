import { quote } from './catalog';
import type { Fields } from './parse';

/** Цех: три мастера, каждый ведёт один заказ за раз. Дни календарные, как в документах мастерской. */
export const MASTERS = ['Илья', 'Рустам', 'Надя'] as const;

export interface Job {
  dealId: string;
  master: number;
  /** Начало первого дня работы */
  start: number;
  days: number;
}

export const dayStart = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
/** Прибавляет календарные дни. Через setDate, чтобы перевод часов не сдвигал полночь. */
export const addDays = (t: number, n: number) => {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
};
export const daysBetween = (a: number, b: number) => Math.round((dayStart(b) - dayStart(a)) / 86_400_000);

export const jobEnd = (j: Job) => addDays(j.start, j.days);
export const started = (j: Job, now: number) => j.start <= dayStart(now);
/** Доля сделанной работы от 0 до 1. */
export const progress = (j: Job, now: number) => Math.min(1, Math.max(0, (now - j.start) / (jobEnd(j) - j.start)));
export const workDays = (f: Fields) => (f.product ? quote(f.product, f.qty ?? 1, f.material ?? 'oak').days : 0);

/** Ближайшее окно: кто из мастеров освободится раньше и когда заказ будет готов. */
export function slot(jobs: readonly Job[], days: number, now: number): { master: number; start: number; ready: number } {
  const today = dayStart(now);
  let best = { master: 0, start: Infinity };
  MASTERS.forEach((_, master) => {
    const start = Math.max(today, ...jobs.filter((j) => j.master === master).map(jobEnd));
    if (start < best.start) best = { master, start };
  });
  return { ...best, ready: addDays(best.start, days) };
}

export function place(jobs: readonly Job[], dealId: string, days: number, now: number): Job[] {
  if (!days || jobs.some((j) => j.dealId === dealId)) return [...jobs];
  const { master, start } = slot(jobs, days, now);
  return [...jobs, { dealId, master, start, days }];
}

/** Раздвигает работы одного мастера, чтобы они не пересекались. Порядок не меняется. */
function settle(list: Job[], now: number): Job[] {
  let free = -Infinity;
  return list.map((j) => {
    // Начатая работа стоит на месте. Сдвигается она, только если затянулась предыдущая.
    const start = Math.max(j.start, free, started(j, now) ? j.start : dayStart(now));
    const next = start === j.start ? j : { ...j, start };
    free = jobEnd(next);
    return next;
  });
}

/** Перенос заказа мышью: к другому мастеру или на другой день. Начатую работу не двигаем, соседей раздвигаем. */
export function shift(jobs: readonly Job[], dealId: string, master: number, start: number, now: number): Job[] {
  const job = jobs.find((j) => j.dealId === dealId);
  if (!job || started(job, now) || !MASTERS[master]) return [...jobs];
  const rest = jobs.filter((j) => j !== job && j.master === master).sort((a, b) => a.start - b.start);
  let want = Math.max(dayStart(start), addDays(dayStart(now), rest.length ? 0 : 1));
  const under = rest.find((j) => j.start <= want && want < jobEnd(j));
  let before = rest.filter((j) => j.start < want);
  if (under) {
    // Бросили на первую половину чужого заказа: встаём перед ним. На вторую: сразу после.
    const first = !started(under, now) && want < addDays(under.start, under.days / 2);
    want = first ? under.start : jobEnd(under);
    before = rest.filter((j) => (first ? j.start < under.start : j.start <= under.start));
  }
  const row = settle([...before, { ...job, master, start: want }, ...rest.filter((j) => !before.includes(j))], now);
  return [...jobs.filter((j) => j !== job && j.master !== master), ...row];
}

/** Раскладывает ещё не начатые заказы: раньше срок, раньше в работу. Начатые остаются на месте. */
export function planByDeadline(jobs: readonly Job[], deadline: (dealId: string) => number | undefined, now: number): Job[] {
  const fixed = jobs.filter((j) => started(j, now));
  const queue = jobs
    .filter((j) => !started(j, now))
    .sort((a, b) => (deadline(a.dealId) ?? Infinity) - (deadline(b.dealId) ?? Infinity) || a.start - b.start);
  return queue.reduce((out, j) => place(out, j.dealId, j.days, now), fixed);
}

/** На сколько дней готовность позже обещанного срока. Ноль, если успеваем. */
export const overdue = (j: Job, deadline?: number) => (deadline === undefined ? 0 : Math.max(0, daysBetween(deadline, jobEnd(j))));

/** Клиент изменил количество: длина работы меняется, соседи раздвигаются. */
export function resize(jobs: readonly Job[], dealId: string, days: number, now: number): Job[] {
  const job = jobs.find((j) => j.dealId === dealId);
  if (!job || !days || job.days === days) return [...jobs];
  const row = jobs.filter((j) => j.master === job.master).map((j) => (j === job ? { ...j, days } : j)).sort((a, b) => a.start - b.start);
  return [...jobs.filter((j) => j.master !== job.master), ...settle(row, now)];
}
