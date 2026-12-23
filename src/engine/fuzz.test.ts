import { describe, it, expect } from 'vitest';
import {
  isOpen,
  reduce,
  summary,
  type Action,
  type Channel,
  type State,
  type StageId,
} from './crm';
import type { Fields } from './parse';
import { MATERIALS, PRODUCTS } from './catalog';
import { jobEnd, workDays } from './shop';
import { seed } from './seed';
import { todo } from './today';

const NOW = new Date(2026, 11, 23, 18).getTime();
const DAY = 86_400_000;
const STAGES: StageId[] = ['new', 'measure', 'quote', 'make', 'done'];
const CHANNELS: Channel[] = ['telegram', 'site', 'mail'];
const TEXTS = [
  '',
  'Обеденный стол из дуба, до 90 тысяч, к 1 марта. Анна, +7 900 555-01-99',
  'Комод из ореха, бюджет 80 тысяч, к 1 марта. Соня, sonya@example.com',
  '2 комода из ореха, бюджет 100 тысяч, к 1 марта. Соня, sonya@example.com',
  'Два кресла в гостиную, 130к, через 9 недель. Это Тимур, @timur_home',
  '3 кресла из ясеня, до 150 тысяч, к 1 марта, @timur_home',
  'Обеденный стол из ореха 200 на 100, бюджет 95 тысяч, к 1 марта, anton@example.com',
  'Нужен стеллаж из дуба 120 на 200, до 55 тысяч, к 1 марта. Ольга, @olga_books',
  '5 стеллажей из дуба, до 120 тысяч, к 1 марта, artem@example.com',
  'Скамья из дуба, 40к, к 1 марта. Юля, @yulia_doma',
  '4 скамьи из ясеня, до 80 тысяч, к 1 марта. Юля, @yulia_doma',
  'Табурет из дуба, 15к, к 1 марта. Лена, @lena_kofe',
  '10 табуретов из дуба, до 150 тысяч, к 1 марта. Лена, @lena_kofe',
  'Кровать из ореха 160 на 200, бюджет до 130 тысяч, к 1 марта. Павел, +7 900 555-01-14',
  '2 кровати из ореха, до 200 тысяч, к 1 марта. Павел, +7 900 555-01-14',
  'Бюджет 50000, к 1 марта, Иван, ivan@example.com',
  'бюджет 60000 к 1 марта иван@example.com',
];

function mulberry32(seedValue: number) {
  let a = seedValue | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deepFreeze<T>(o: T): T {
  if (o === null || typeof o !== 'object' || Object.isFrozen(o)) return o;
  Object.freeze(o);
  Object.values(o).forEach(deepFreeze);
  return o;
}

const pick = <T,>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

const ACTION_KINDS: Action['type'][] = [
  'receive', 'receive', 'receive',
  'send', 'send', 'send',
  'move', 'move', 'move',
  'client', 'client', 'client',
  'edit', 'edit',
  'offer', 'offer',
  'offerSeen',
  'offerWood', 'offerWood',
  'accept', 'accept',
  'task', 'task',
  'lose', 'lose',
  'shift', 'shift',
  'plan',
  'crm',
  'ask',
  'say',
  'note',
  'rules',
];

function genAction(state: State, now: number, rng: () => number, counter: number): Action {
  const leadIds = state.leads.map((l) => l.id);
  const dealIds = state.deals.map((d) => d.id);
  const someLead = () => {
    if (!leadIds.length) return `ghost-${counter}`;
    const r = rng();
    if (r < 0.7) return leadIds[Math.floor(rng() * Math.min(3, leadIds.length))];
    if (r < 0.9) return pick(rng, leadIds);
    return rng() < 0.5 ? 'ghost' : `ghost-${counter}`;
  };
  const someDeal = () => {
    if (!dealIds.length) return `missing-${counter}`;
    const r = rng();
    if (r < 0.7) return dealIds[Math.floor(rng() * Math.min(3, dealIds.length))];
    if (r < 0.9) return pick(rng, dealIds);
    return rng() < 0.5 ? 'missing' : `missing-${counter}`;
  };
  const kind = pick(rng, ACTION_KINDS);
  switch (kind) {
    case 'receive':
      return {
        type: 'receive',
        id: rng() < 0.15 && leadIds.length ? pick(rng, leadIds) : `r-${counter}`,
        channel: pick(rng, CHANNELS),
        text: pick(rng, TEXTS),
        reply: rng() < 0.5 ? `Бюджет до ${50000 + Math.floor(rng() * 150) * 1000}, к 1 марта` : undefined,
        now,
      };
    case 'client':
      return { type: 'client', leadId: someLead(), text: pick(rng, TEXTS), now };
    case 'say':
      return { type: 'say', leadId: someLead(), text: rng() < 0.2 ? '   ' : 'Сообщение менеджера', now };
    case 'ask':
      return { type: 'ask', leadId: someLead(), now };
    case 'edit': {
      const patch: Fields = {};
      if (rng() < 0.5) patch.product = pick(rng, PRODUCTS).id;
      if (rng() < 0.4) patch.qty = 1 + Math.floor(rng() * 4);
      if (rng() < 0.4) patch.material = pick(rng, MATERIALS).id;
      if (rng() < 0.5) patch.budget = pick(rng, [0, 1000, 50000, 150000]);
      if (rng() < 0.4) patch.deadline = now + Math.floor(rng() * 40) * DAY;
      if (rng() < 0.3) patch.contact = pick(rng, ['@timur_home', 'new@example.com', 'sonya@example.com']);
      if (rng() < 0.3) patch.name = 'Иван';
      if (rng() < 0.2) patch.size = '100 × 200 см';
      return { type: 'edit', leadId: someLead(), patch, now };
    }
    case 'send':
      return { type: 'send', leadId: someLead(), now, separate: rng() < 0.3 };
    case 'crm':
      return { type: 'crm', online: rng() < 0.5, now };
    case 'move':
      return { type: 'move', dealId: someDeal(), stage: pick(rng, STAGES), now };
    case 'task':
      return {
        type: 'task',
        dealId: someDeal(),
        task: rng() < 0.5 ? { text: 'Позвонить', due: now + (Math.floor(rng() * 5) - 2) * DAY } : undefined,
        now,
      };
    case 'note':
      return { type: 'note', dealId: someDeal(), text: rng() < 0.2 ? '  ' : 'Заметка', now };
    case 'lose':
      return { type: 'lose', dealId: someDeal(), reason: rng() < 0.6 ? (rng() < 0.5 ? 'Дорого' : 'Не успели') : undefined, now };
    case 'offer':
      return { type: 'offer', dealId: someDeal(), now };
    case 'offerSeen':
      return { type: 'offerSeen', dealId: someDeal(), now };
    case 'offerWood':
      return { type: 'offerWood', dealId: someDeal(), material: pick(rng, MATERIALS).id, now };
    case 'accept':
      return { type: 'accept', dealId: someDeal(), now };
    case 'shift':
      return {
        type: 'shift',
        dealId: someDeal(),
        master: Math.floor(rng() * 5) - 1,
        start: now + (Math.floor(rng() * 16) - 5) * DAY,
        now,
      };
    case 'plan':
      return { type: 'plan', now };
    default:
      return {
        type: 'rules',
        patch: {
          askMissing: rng() < 0.5,
          dedupe: rng() < 0.5,
          senior: rng() < 0.5,
          seniorFrom: pick(rng, [0, 50000, 150000, 1_000_000]),
        },
        now,
      };
  }
}

function check1(state: State): string[] {
  const errors: string[] = [];
  const dealIds = new Set<string>();
  const nums = new Set<number>();
  const leadIds = new Set(state.leads.map((l) => l.id));
  for (const d of state.deals) {
    if (dealIds.has(d.id)) errors.push(`duplicate deal id ${d.id}`);
    dealIds.add(d.id);
    if (nums.has(d.num)) errors.push(`duplicate deal num ${d.num}`);
    nums.add(d.num);
    if (!leadIds.has(d.leadId)) errors.push(`deal ${d.id} missing lead ${d.leadId}`);
  }
  for (const l of state.leads) {
    if (l.status === 'sent') {
      if (!l.dealId) errors.push(`sent lead ${l.id} has no dealId`);
      else if (!dealIds.has(l.dealId)) errors.push(`sent lead ${l.id} dealId ${l.dealId} missing`);
    }
  }
  return errors;
}

function check2(state: State): string[] {
  const errors: string[] = [];
  const makeDeals = state.deals.filter((d) => d.stage === 'make' && !d.lost);
  for (const d of makeDeals) {
    const jobs = state.jobs.filter((j) => j.dealId === d.id);
    if (d.fields.product) {
      if (jobs.length !== 1) errors.push(`deal ${d.id} in make with product has ${jobs.length} jobs`);
      else if (jobs[0].days !== workDays(d.fields)) errors.push(`deal ${d.id} job days ${jobs[0].days} != ${workDays(d.fields)}`);
    } else if (jobs.length !== 0) errors.push(`deal ${d.id} in make without product has ${jobs.length} jobs`);
  }
  for (const j of state.jobs) {
    const d = state.deals.find((x) => x.id === j.dealId);
    if (!d) errors.push(`job for missing deal ${j.dealId}`);
    else if (d.stage !== 'make' || d.lost) errors.push(`job for deal ${d.id} stage ${d.stage} lost ${d.lost}`);
    else if (j.days !== workDays(d.fields)) errors.push(`job ${j.dealId} days ${j.days} != ${workDays(d.fields)}`);
  }
  for (const master of [0, 1, 2]) {
    const list = state.jobs.filter((j) => j.master === master).sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length; i++) {
      for (let k = i + 1; k < list.length; k++) {
        const a = list[i];
        const b = list[k];
        if (a.start < jobEnd(b) && b.start < jobEnd(a)) {
          errors.push(`jobs overlap on master ${master}: ${a.dealId} [${a.start}, ${jobEnd(a)}) vs ${b.dealId} [${b.start}, ${jobEnd(b)})`);
        }
      }
    }
  }
  return errors;
}

function check3(state: State, before: State, action: Action): string[] {
  const errors: string[] = [];
  if (action.type !== 'accept') return errors;
  const beforeDeal = before.deals.find((d) => d.id === action.dealId);
  const afterDeal = state.deals.find((d) => d.id === action.dealId);
  if (beforeDeal?.offer?.acceptedAt !== undefined && afterDeal?.offer?.acceptedAt !== beforeDeal.offer.acceptedAt) {
    errors.push(`deal ${action.dealId} accepted twice`);
  }
  if (!beforeDeal?.offer && afterDeal?.offer?.acceptedAt !== undefined) {
    errors.push(`deal ${action.dealId} accepted without offer`);
  }
  if ((!beforeDeal?.offer || beforeDeal.offer.acceptedAt !== undefined) && state !== before) {
    errors.push(`deal ${action.dealId} accept action changed state despite no valid accept`);
  }
  return errors;
}

function check4(state: State, sum: ReturnType<typeof summary>): string[] {
  const errors: string[] = [];
  const open = state.deals.filter(isOpen);
  const openMoney = open.reduce((t, d) => t + d.sum, 0);
  if (sum.money !== openMoney) errors.push(`summary money ${sum.money} != open sum ${openMoney}`);
  const byStageCount = sum.byStage.reduce((t, s) => t + s.count, 0);
  const notLost = state.deals.filter((d) => !d.lost).length;
  if (byStageCount !== notLost) errors.push(`byStage count ${byStageCount} != not lost ${notLost}`);
  return errors;
}

function check5(state: State): string[] {
  const errors: string[] = [];
  if (state.crmOnline) {
    for (const l of state.leads) if (l.status === 'queued') errors.push(`queued lead ${l.id} while crm online`);
  }
  return errors;
}

function check6(state: State, now: number): string[] {
  const errors: string[] = [];
  let todos: ReturnType<typeof todo>;
  try {
    todos = todo(state, now);
  } catch (e) {
    return [`todo threw: ${String(e)}`];
  }
  const seen = new Set<string>();
  for (const t of todos) {
    if (seen.has(t.id)) errors.push(`duplicate todo id ${t.id}`);
    seen.add(t.id);
  }
  for (const t of todos) {
    if (!t.run.length) continue;
    try {
      let next = state;
      for (const step of t.run) next = reduce(deepFreeze(next), { ...step, now } as Action);
      const ids = todo(next, now).map((x) => x.id);
      if (ids.includes(t.id)) errors.push(`todo id ${t.id} (${t.button}) remains after own actions`);
    } catch (e) {
      errors.push(`todo action threw for ${t.id}: ${String(e)}`);
    }
  }
  return errors;
}

function check8(state: State, sum: ReturnType<typeof summary>): string[] {
  const errors: string[] = [];
  for (const d of state.deals) {
    if (!Number.isFinite(d.sum) || d.sum < 0) errors.push(`deal ${d.id} sum invalid ${d.sum}`);
  }
  if (!Number.isFinite(sum.money) || sum.money < 0) errors.push(`summary.money invalid ${sum.money}`);
  for (const s of sum.byStage) {
    if (!Number.isFinite(s.sum) || s.sum < 0) errors.push(`byStage ${s.id} sum invalid ${s.sum}`);
  }
  return errors;
}

const assertInvariant = (inv: number, errors: string[], ctx: string) => {
  if (errors.length) expect(errors, `invariant ${inv} failed at ${ctx}`).toEqual([]);
};

describe('случайные прогоны', () => {
  it('18 000 случайных действий не нарушают правил системы', () => {
    const base = seed(NOW);
    for (let r = 0; r < 300; r++) {
      const rng = mulberry32(0x1234567 + r * 7919);
      let state: State = structuredClone(base);
      let now = NOW;
      for (let step = 0; step < 60; step++) {
        now += Math.floor(rng() * 4) * DAY;
        const action = genAction(state, now, rng, step);
        const before = state;
        deepFreeze(before);
        let next: State;
        try {
          next = reduce(before, action);
        } catch (e) {
          throw new Error(`invariant 7 failed at run ${r} step ${step} action ${JSON.stringify(action)}: ${String(e)}`);
        }
        const ctx = `run ${r} step ${step} action ${JSON.stringify(action)}`;
        assertInvariant(1, check1(next), ctx);
        assertInvariant(2, check2(next), ctx);
        assertInvariant(3, check3(next, before, action), ctx);
        const sum = summary(next, now);
        assertInvariant(4, check4(next, sum), ctx);
        assertInvariant(5, check5(next), ctx);
        // Полная проверка списка дел дорогая: выборочной хватает
        if ((r + step) % 15 === 0) assertInvariant(6, check6(next, now), ctx);
        assertInvariant(8, check8(next, sum), ctx);
        state = next;
      }
    }
  }, 30_000);
});
