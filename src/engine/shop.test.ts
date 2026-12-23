import { describe, expect, it } from 'vitest';
import { check, late, payload, priceLines, reduce, type Action, type State } from './crm';
import { parse } from './parse';
import { seed } from './seed';
import { addDays, dayStart, daysBetween, jobEnd, MASTERS, overdue, place, planByDeadline, progress, shift, slot, started, type Job } from './shop';
import { todo } from './today';

const NOW = new Date(2026, 11, 23, 18).getTime();
const TODAY = dayStart(NOW);
const job = (dealId: string, master: number, from: number, days: number): Job => ({ dealId, master, start: addDays(TODAY, from), days });
const clash = (jobs: Job[]) => jobs.some((a, i) => jobs.some((b, k) => i < k && a.master === b.master && a.start < jobEnd(b) && b.start < jobEnd(a)));
const run = (s: State, ...list: object[]) => list.reduce<State>((x, a) => reduce(x, { ...a, now: NOW } as Action), s);
const FULL = 'Обеденный стол из дуба, до 90 тысяч, к 1 марта. Анна, +7 900 555-01-99';
const withDeal = (text = FULL) => run({ ...seed(NOW), leads: [], deals: [], runs: [], jobs: [] }, { type: 'receive', id: 'a', channel: 'site', text }, { type: 'send', leadId: 'a' });

describe('расписание цеха', () => {
  it('заказ получает мастер, который освободится раньше', () => {
    expect(slot([], 10, NOW)).toEqual({ master: 0, start: TODAY, ready: addDays(TODAY, 10) });
    const jobs = [job('a', 0, -2, 10), job('b', 1, 0, 5), job('c', 2, -1, 20)];
    expect(slot(jobs, 7, NOW)).toEqual({ master: 1, start: addDays(TODAY, 5), ready: addDays(TODAY, 12) });
  });
  it('повторная постановка не занимает второго мастера', () => expect(place(place([], 'a', 5, NOW), 'a', 5, NOW)).toHaveLength(1));
  it('перенос раздвигает соседей, начатую работу не трогает', () => {
    const jobs = [job('go', 0, -3, 10), job('x', 0, 7, 10), job('y', 0, 17, 5), job('z', 1, 4, 6)];
    const s = shift(jobs, 'z', 0, addDays(TODAY, 8), NOW);
    expect(clash(s)).toBe(false);
    expect(s.find((j) => j.dealId === 'z')).toMatchObject({ master: 0, start: addDays(TODAY, 7) });
    expect(s.find((j) => j.dealId === 'go')).toEqual(jobs[0]);
    expect(shift(jobs, 'go', 1, addDays(TODAY, 30), NOW)).toEqual(jobs);
  });
  it('на занятое или прошедшее место заказ не встаёт', () => {
    const jobs = [job('go', 0, -3, 10), job('z', 1, 4, 6)];
    expect(shift(jobs, 'z', 0, addDays(TODAY, -5), NOW).find((j) => j.dealId === 'z')!.start).toBe(addDays(TODAY, 7));
    expect(clash(shift(jobs, 'z', 0, addDays(TODAY, 2), NOW))).toBe(false);
  });
  it('раскладка по срокам убирает опоздание в стартовых данных', () => {
    const s = seed(NOW);
    const behind = (x: State) => x.jobs.filter((j) => overdue(j, x.deals.find((d) => d.id === j.dealId)?.fields.deadline)).length;
    expect(behind(s)).toBe(1);
    const next = run(s, { type: 'plan' });
    expect(behind(next)).toBe(0);
    expect(clash(next.jobs)).toBe(false);
    expect(next.jobs.filter((j) => started(j, NOW))).toEqual(s.jobs.filter((j) => started(j, NOW)));
    expect(run(next, { type: 'plan' })).toBe(next);
  });
  it('заказ без срока ждёт после срочных', () => {
    const jobs = [job('n', 0, 1, 5), job('u', 0, 6, 5)];
    const p = planByDeadline(jobs, (id) => (id === 'u' ? addDays(TODAY, 9) : undefined), NOW);
    expect(p.find((j) => j.dealId === 'u')!.start).toBe(TODAY);
  });
  it('доля готовности не выходит за границы', () => {
    expect(progress(job('a', 0, 3, 10), NOW)).toBe(0);
    expect(progress(job('a', 0, -30, 10), NOW)).toBe(1);
    expect(progress(job('a', 0, -5, 10), NOW)).toBeCloseTo(0.575);
  });
  it('перевод часов не сдвигает полночь', () => {
    for (let i = 0; i < 400; i += 7) expect(new Date(addDays(TODAY, i)).getHours()).toBe(0);
    expect(daysBetween(TODAY, addDays(TODAY, 200))).toBe(200);
  });
});

describe('цех и сделки', () => {
  it('этап «Изготовление» занимает мастера, уход с него и отказ освобождают', () => {
    const made = run(withDeal(), { type: 'move', dealId: 'd-a', stage: 'make' });
    expect(made.jobs).toHaveLength(1);
    expect(run(made, { type: 'move', dealId: 'd-a', stage: 'done' }).jobs).toHaveLength(0);
    const lost = run(made, { type: 'lose', dealId: 'd-a', reason: 'Дорого' });
    expect(lost.jobs).toHaveLength(0);
    expect(run(lost, { type: 'lose', dealId: 'd-a' }).jobs).toHaveLength(1);
  });
  it('срок считается с учётом очереди', () => {
    const f = parse('Скамья из дуба, 40к, к 10 января', NOW).fields;
    expect(check(f, NOW).at(-1)).toMatchObject({ ok: true, text: 'Делаем 12\u00a0дней, успеваем' });
    const busy = MASTERS.map((_, i) => job(`b${i}`, i, -1, 12));
    expect(check(f, NOW, busy).at(-1)).toMatchObject({ ok: false });
    expect(check(f, NOW, busy).at(-1)!.text).toContain('Цех свободен с 3\u00a0января');
  });
  it('клиент добавил изделий, работа стала длиннее, соседи сдвинулись', () => {
    let s = run(withDeal('Табурет из дуба, 15к, к 1 марта, a@example.com'), { type: 'move', dealId: 'd-a', stage: 'make' });
    s = run(s, { type: 'receive', id: 'b', channel: 'site', text: 'Давайте 4 табурета, 60к, a@example.com' }, { type: 'send', leadId: 'b' });
    expect(s.jobs).toMatchObject([{ dealId: 'd-a', days: 19 }]);
  });
  it('в расписании только сделки в изготовлении', () => {
    const s = seed(NOW);
    expect(s.jobs.map((j) => j.dealId).sort()).toEqual(s.deals.filter((d) => d.stage === 'make').map((d) => d.id).sort());
    expect(clash(s.jobs)).toBe(false);
  });
});

describe('предложение клиенту', () => {
  it('цена раскладывается без остатка', () => {
    for (const t of ['Стол из ореха', '3 кресла из ясеня', 'Скамья', '7 табуретов из ореха']) {
      const lines = priceLines(parse(t, NOW).fields);
      expect(lines.slice(0, -1).reduce((x, l) => x + l.sum, 0), t).toBe(lines.at(-1)!.sum);
    }
  });
  it('согласие меняет сумму, ставит заказ в цех и срабатывает один раз', () => {
    let s = run(withDeal(), { type: 'offer', dealId: 'd-a' });
    expect(s.deals[0]).toMatchObject({ stage: 'quote', sum: 68000 });
    s = run(s, { type: 'offerWood', dealId: 'd-a', material: 'walnut' });
    expect(s.deals[0].sum).toBe(85000);
    s = run(s, { type: 'accept', dealId: 'd-a' });
    expect(s.deals[0]).toMatchObject({ stage: 'make', sum: 85000 });
    expect(s.jobs).toHaveLength(1);
    expect(run(s, { type: 'accept', dealId: 'd-a' })).toBe(s);
    expect(run(s, { type: 'offerWood', dealId: 'd-a', material: 'oak' }).deals[0].fields.material).toBe('walnut');
  });
  it('без отправленного предложения согласиться нельзя', () => {
    const s = withDeal();
    expect(run(s, { type: 'accept', dealId: 'd-a' })).toBe(s);
  });
  it('в CRM уходит дата по местному времени и ключ повтора', () => {
    const p = payload(withDeal().leads[0]);
    expect(p.headers['Idempotency-Key']).toBe('a');
    expect(p.body).toMatchObject({ deadline: '2027-03-01', budget: 90000, item: { product: 'table', qty: 1, material: 'oak' } });
  });
});

describe('список на сегодня', () => {
  it('каждая кнопка убирает своё дело из списка', () => {
    const s = seed(NOW);
    expect(todo(s, NOW).length).toBeGreaterThan(3);
    for (const t of todo(s, NOW)) if (t.run.length) expect(todo(run(s, ...t.run), NOW).map((x) => x.id), t.title).not.toContain(t.id);
  });
  it('если сделать всё, список пустеет', () => {
    let s = run(seed(NOW), { type: 'plan' });
    for (let i = 0; i < 30; i++) {
      const t = todo(s, NOW).find((x) => x.run.length);
      if (!t) break;
      s = run(s, ...t.run);
    }
    expect(todo(s, NOW)).toEqual([]);
  });
  it('опоздание цеха видно в сделке', () => {
    const s = seed(NOW);
    expect(late(s.deals.find((d) => d.id === 'd-p13')!, NOW, s.jobs)).toBe('цех опаздывает на 7\u00a0дней');
  });
});
