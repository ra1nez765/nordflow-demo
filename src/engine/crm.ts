import { materialById, productById, quote, type MaterialId } from './catalog';
import { date, days, rub } from './format';
import { merge, missing, parse, type Fields, type Required } from './parse';
import { dayStart, jobEnd, MASTERS, overdue, place, planByDeadline, resize, shift, slot, workDays, type Job } from './shop';

export const STAGES = [
  { id: 'new', title: 'Новые', limit: 4 },
  { id: 'measure', title: 'Замер', limit: 48 },
  { id: 'quote', title: 'Расчёт', limit: 24 },
  { id: 'make', title: 'Изготовление', limit: 0 },
  { id: 'done', title: 'Готово', limit: 0 },
] as const;
export type StageId = (typeof STAGES)[number]['id'];
export const stageTitle = (id: StageId) => STAGES.find((s) => s.id === id)!.title;

export type Channel = 'telegram' | 'site' | 'mail';
export const CHANNELS: Record<Channel, string> = { telegram: 'Telegram', site: 'Сайт', mail: 'Почта' };

export interface Message { from: 'client' | 'manager' | 'auto'; text: string; at: number; /** Сделка, на предложение по которой ведёт сообщение */ offer?: string }
export interface Lead {
  id: string;
  channel: Channel;
  messages: Message[];
  fields: Fields;
  /** Поля, исправленные менеджером. Разбор новых сообщений их не трогает. */
  locked: (keyof Fields)[];
  /** new: ждёт решения; asked: ждём ответа клиента; queued: CRM недоступна; sent: сделка создана */
  status: 'new' | 'asked' | 'queued' | 'sent';
  dealId?: string;
  /** Ответ, который пришлёт вымышленный клиент, если его переспросить */
  reply?: string;
}
export interface LogEntry { at: number; text: string }
/** Предложение клиенту: страница с изделием, ценой и сроком. Клиент сам выбирает дерево и соглашается. */
export interface Offer { sentAt: number; seenAt?: number; acceptedAt?: number }
export interface Deal {
  id: string;
  num: number;
  leadId: string;
  channel: Channel;
  fields: Fields;
  stage: StageId;
  stageSince: number;
  createdAt: number;
  sum: number;
  senior: boolean;
  task?: { text: string; due: number };
  offer?: Offer;
  lost?: string;
  log: LogEntry[];
}
export interface Rules { askMissing: boolean; dedupe: boolean; senior: boolean; seniorFrom: number }
export interface Run { at: number; text: string; leadId?: string; tone: 'ok' | 'wait' | 'info' }
export interface State {
  leads: Lead[];
  deals: Deal[];
  /** Расписание цеха. Работа есть только у сделок на этапе «Изготовление». */
  jobs: Job[];
  crmOnline: boolean;
  rules: Rules;
  runs: Run[];
  nextNum: number;
}

export type Action =
  | { type: 'receive'; id: string; channel: Channel; text: string; reply?: string; now: number }
  | { type: 'client'; leadId: string; text: string; now: number }
  | { type: 'say'; leadId: string; text: string; now: number }
  | { type: 'ask'; leadId: string; now: number }
  | { type: 'edit'; leadId: string; patch: Fields; now: number }
  | { type: 'send'; leadId: string; now: number; separate?: boolean }
  | { type: 'crm'; online: boolean; now: number }
  | { type: 'move'; dealId: string; stage: StageId; now: number }
  | { type: 'task'; dealId: string; task?: { text: string; due: number }; now: number }
  | { type: 'note'; dealId: string; text: string; now: number }
  | { type: 'lose'; dealId: string; reason?: string; now: number }
  | { type: 'offer'; dealId: string; now: number }
  | { type: 'offerSeen'; dealId: string; now: number }
  | { type: 'offerWood'; dealId: string; material: MaterialId; now: number }
  | { type: 'spec'; dealId: string; patch: Pick<Fields, 'material' | 'qty'>; now: number }
  | { type: 'accept'; dealId: string; now: number }
  | { type: 'shift'; dealId: string; master: number; start: number; now: number }
  | { type: 'plan'; now: number }
  | { type: 'rules'; patch: Partial<Rules>; now: number }
  | { type: 'restore'; state: State };

const HOUR = 3_600_000;
export const hoursOf = (ms: number) => Math.floor(ms / HOUR);

export const priceOf = (f: Fields) => (f.product ? quote(f.product, f.qty ?? 1, f.material ?? 'oak') : undefined);

export function itemTitle(f: Fields) {
  if (!f.product) return 'Изделие не указано';
  const p = productById(f.product);
  return (f.qty ?? 1) > 1 ? `${p.title}\u00a0×\u00a0${f.qty}` : p.title;
}
export const itemDetails = (f: Fields) =>
  [f.material && materialById(f.material).title, f.size?.replace(/ /g, '\u00a0')].filter(Boolean).join(', ');

/** Из чего сложилась цена. Последняя строка всегда равна сумме предыдущих. */
export function priceLines(f: Fields): { text: string; sum: number }[] {
  if (!f.product) return [];
  const p = productById(f.product);
  const qty = f.qty ?? 1;
  const wood = materialById(f.material ?? 'oak');
  const one = quote(f.product, 1, 'oak').price;
  const all = quote(f.product, qty, f.material ?? 'oak').price;
  const out = [{ text: qty > 1 ? `${p.title} из дуба, ${qty} × ${rub(one)}` : `${p.title} из дуба`, sum: one * qty }];
  if (wood.factor !== 1) out.push({ text: `${wood.title[0].toUpperCase()}${wood.title.slice(1)}, ${wood.factor > 1 ? 'дороже' : 'дешевле'} на ${Math.round(Math.abs(wood.factor - 1) * 100)}\u00a0%`, sum: all - one * qty });
  return [...out, { text: 'Итого', sum: all }];
}

/** Сверка заявки с прайсом и сроками. Каждая строка объясняет, на чём основана. */
export function check(f: Fields, now: number, jobs: readonly Job[] = []): { ok: boolean; text: string; kind: 'budget' | 'deadline' }[] {
  const q = priceOf(f);
  if (!q) return [];
  const out: { ok: boolean; text: string; kind: 'budget' | 'deadline' }[] = [];
  if (f.budget !== undefined) {
    const diff = f.budget - q.price;
    out.push({ kind: 'budget', ok: diff >= 0, text: diff >= 0 ? `По прайсу ${rub(q.price)}, в бюджет укладываемся` : `По прайсу ${rub(q.price)}, не хватает ${rub(-diff)}` });
  }
  if (f.deadline !== undefined) {
    const { start, ready } = slot(jobs, q.days, now);
    const wait = start > dayStart(now) ? `Цех свободен с ${date(start, now)}, работы на ${days(q.days)}` : `Делаем ${days(q.days)}`;
    out.push({
      kind: 'deadline',
      ok: ready <= f.deadline,
      text: ready <= f.deadline ? `${wait}, успеваем` : `${wait}, будет готово ${date(ready, now)}`,
    });
  }
  return out;
}

const ASK: Record<Required, string> = {
  product: 'какая мебель нужна',
  budget: 'на какой бюджет рассчитываете',
  deadline: 'к какой дате нужен заказ',
  contact: 'как с вами связаться: телефон, почта или Telegram',
};
/** Один вопрос сразу про всё, чего не хватает. Клиента не спрашивают о том, что он уже написал. */
export function question(f: Fields) {
  const list = missing(f).map((k) => ASK[k]);
  if (!list.length) return '';
  const last = list.pop()!;
  const hello = f.name ? `${f.name}, здравствуйте!` : 'Здравствуйте!';
  return `${hello} Подскажите, пожалуйста, ${list.length ? `${list.join(', ')} и ${last}` : last}?`;
}

/** Черновик ответа клиенту: цена и срок из прайса, без обещаний сверх документов. */
export function draft(f: Fields, now: number, jobs: readonly Job[] = []) {
  const q = priceOf(f);
  const hello = f.name ? `${f.name}, здравствуйте!` : 'Здравствуйте!';
  if (!q || !f.product) return question(f);
  const p = productById(f.product);
  const count = (f.qty ?? 1) > 1 ? `, ${f.qty} шт.` : '';
  const lines = [`${hello} ${p.title} ${materialById(f.material ?? 'oak').of}${count}: цена от ${rub(q.price)}, изготовление ${days(q.days)}.`];
  if (f.deadline !== undefined) {
    const { start, ready } = slot(jobs, q.days, now);
    const from = start > dayStart(now) ? `если начать ${date(start, now)}, когда освободится мастер` : 'если начать сегодня';
    lines.push(ready <= f.deadline ? `К ${date(f.deadline, now)} успеваем.` : `К ${date(f.deadline, now)} не успеем: ${from}, будет готово ${date(ready, now)}. Подойдёт?`);
  }
  if (f.budget !== undefined && f.budget < q.price) {
    const ash = quote(f.product, f.qty ?? 1, 'ash').price;
    lines.push(f.material !== 'ash' && ash <= f.budget ? `Если взять ясень, получится от ${rub(ash)} и уложимся в ваш бюджет.` : 'Цена выше вашего бюджета. Могу предложить размер поменьше.');
  }
  if (f.size) lines.push('Точную сумму по вашему размеру назовём после замера.');
  return lines.join(' ');
}

const contactKey = (c?: string) => c?.toLowerCase().replace(/[^\da-z@.]/g, '');
export const isOpen = (d: Deal) => !d.lost && d.stage !== 'done';
const ofContact = (state: State, lead: Lead) => {
  const key = contactKey(lead.fields.contact);
  return key ? state.deals.filter((d) => isOpen(d) && d.leadId !== lead.id && contactKey(d.fields.contact) === key) : [];
};
/** Открытая сделка того же клиента о том же изделии. Другое изделие старую сделку не меняет. */
export const twin = (state: State, lead: Lead) =>
  ofContact(state, lead).find((d) => !lead.fields.product || !d.fields.product || d.fields.product === lead.fields.product);
/** Открытая сделка того же клиента, но о другом изделии. */
export const neighbour = (state: State, lead: Lead) => (twin(state, lead) ? undefined : ofContact(state, lead)[0]);

/** Сделка стоит дольше нормы для своего этапа, пропустила задачу или обещанную дату. */
export function late(d: Deal, now: number, jobs: readonly Job[] = []): string | undefined {
  if (!isOpen(d)) return undefined;
  if (d.task && d.task.due < now) return 'просрочена задача';
  if (d.stage === 'make' && d.fields.deadline !== undefined && d.fields.deadline + 24 * HOUR < now) return 'прошёл срок заказа';
  const job = d.stage === 'make' ? jobs.find((j) => j.dealId === d.id) : undefined;
  const over = job ? overdue(job, d.fields.deadline) : 0;
  if (over) return `цех опаздывает на ${days(over)}`;
  const limit = STAGES.find((s) => s.id === d.stage)!.limit;
  if (limit && now - d.stageSince > limit * HOUR) return 'дольше нормы на этапе';
  return undefined;
}

const run = (s: State, r: Run): State => ({ ...s, runs: [r, ...s.runs].slice(0, 60) });
const setLead = (s: State, id: string, f: (l: Lead) => Lead): State => ({ ...s, leads: s.leads.map((l) => (l.id === id ? f(l) : l)) });
const setDeal = (s: State, id: string, f: (d: Deal) => Deal): State => ({ ...s, deals: s.deals.map((d) => (d.id === id ? f(d) : d)) });
const who = (l: Lead) => l.fields.name ?? l.fields.contact ?? 'клиент';

function autoAsk(s: State, id: string, now: number): State {
  const lead = s.leads.find((l) => l.id === id)!;
  if (!s.rules.askMissing || lead.status !== 'new' || !missing(lead.fields).length) return s;
  return run(ask(s, id, now, 'auto'), { at: now, leadId: id, tone: 'wait', text: `Не хватает данных, система сама уточнила у клиента (${who(lead)})` });
}

function ask(s: State, id: string, now: number, from: 'manager' | 'auto'): State {
  return setLead(s, id, (l) => {
    const text = question(l.fields);
    return text ? { ...l, status: l.status === 'new' ? 'asked' : l.status, messages: [...l.messages, { from, text, at: now }] } : l;
  });
}

function createDeal(s: State, lead: Lead, now: number): State {
  const sum = lead.fields.budget ?? priceOf(lead.fields)?.price ?? 0;
  const senior = s.rules.senior && sum >= s.rules.seniorFrom;
  const deal: Deal = {
    id: `d-${lead.id}`,
    num: s.nextNum,
    leadId: lead.id,
    channel: lead.channel,
    fields: lead.fields,
    stage: 'new',
    stageSince: now,
    createdAt: now,
    sum,
    senior,
    log: [{ at: now, text: `Сделка создана из заявки, ${CHANNELS[lead.channel]}` }],
  };
  let next: State = { ...s, nextNum: s.nextNum + 1, deals: [deal, ...s.deals] };
  next = setLead(next, lead.id, (l) => ({ ...l, status: 'sent', dealId: deal.id }));
  next = run(next, { at: now, leadId: lead.id, tone: 'ok', text: `Создана сделка № ${deal.num}, ${itemTitle(lead.fields).toLowerCase()}` });
  return senior ? run(next, { at: now, leadId: lead.id, tone: 'info', text: `Сделка № ${deal.num} от ${rub(s.rules.seniorFrom)}, передана старшему менеджеру` }) : next;
}

/** До расчёта сделка стоит столько, сколько назвал клиент, а с этапа «Расчёт» столько, сколько по прайсу. */
const worth = (d: Deal, f: Fields, budget?: number) => (d.stage === 'new' || d.stage === 'measure' ? budget ?? d.sum : priceOf(f)?.price ?? d.sum);

/** Смена этапа. Вход в «Изготовление» занимает мастера, выход освобождает его. */
function toStage(s: State, id: string, stage: StageId, now: number, why?: string): State {
  const d = s.deals.find((x) => x.id === id);
  if (!d || d.lost || d.stage === stage) return s;
  const jobs = stage === 'make' ? place(s.jobs, id, workDays(d.fields), now) : s.jobs.filter((j) => j.dealId !== id);
  const job = jobs.find((j) => j.dealId === id);
  const sum = worth({ ...d, stage }, d.fields);
  const log = [{ at: now, text: why ?? `${stageTitle(d.stage)} → ${stageTitle(stage)}${sum !== d.sum ? `, по прайсу ${rub(sum)}` : ''}` }, ...d.log];
  if (job) log.unshift({ at: now, text: `Цех: ${MASTERS[job.master]} начнёт ${date(job.start, now)}, готово ${date(jobEnd(job), now)}` });
  return { ...setDeal(s, id, () => ({ ...d, stage, sum, stageSince: now, log })), jobs };
}
/** После правки заказа работа в цехе снова совпадает с ним: появляется, если не было, или меняет длину. */
const rejob = (s: State, d: Deal, f: Fields, now: number): Job[] =>
  d.stage !== 'make' || d.lost ? s.jobs : s.jobs.some((j) => j.dealId === d.id) ? resize(s.jobs, d.id, workDays(f), now) : place(s.jobs, d.id, workDays(f), now);
const offerPrice = (d: Deal) => priceOf(d.fields)?.price ?? d.sum;

/** Отправка в CRM. Номер заявки служит ключом: сколько ни повторяй, сделка будет одна. */
function deliver(s: State, id: string, now: number, separate = false): State {
  const lead = s.leads.find((l) => l.id === id);
  if (!lead || lead.status === 'sent') return s;
  if (!s.crmOnline) {
    if (lead.status === 'queued') return s;
    return run(setLead(s, id, (l) => ({ ...l, status: 'queued' })), { at: now, leadId: id, tone: 'wait', text: `CRM не отвечает, заявка сохранена и ждёт (${who(lead)})` });
  }
  const same = s.rules.dedupe && !separate ? twin(s, lead) : undefined;
  if (same) {
    let next = setDeal(s, same.id, (d) => {
      const fields = merge(d.fields, lead.fields);
      const sum = worth(d, fields, lead.fields.budget);
      const senior = d.senior || (s.rules.senior && sum >= s.rules.seniorFrom);
      const log = [{ at: now, text: `Клиент написал снова (${CHANNELS[lead.channel]}), данные дополнены` }, ...d.log];
      return { ...d, fields, sum, senior, log: senior && !d.senior ? [{ at: now, text: `Сумма от ${rub(s.rules.seniorFrom)}, передана старшему менеджеру` }, ...log] : log };
    });
    next = { ...next, jobs: rejob(next, same, next.deals.find((d) => d.id === same.id)!.fields, now) };
    next = setLead(next, id, (l) => ({ ...l, status: 'sent', dealId: same.id }));
    return run(next, { at: now, leadId: id, tone: 'info', text: `Контакт уже есть в сделке № ${same.num}, вторую не создаём` });
  }
  return createDeal(s, lead, now);
}

export function reduce(s: State, a: Action): State {
  switch (a.type) {
    case 'receive': {
      if (s.leads.some((l) => l.id === a.id)) return s;
      const lead: Lead = { id: a.id, channel: a.channel, reply: a.reply, status: 'new', locked: [], fields: parse(a.text, a.now).fields, messages: [{ from: 'client', text: a.text, at: a.now }] };
      const next = run({ ...s, leads: [lead, ...s.leads] }, { at: a.now, leadId: a.id, tone: 'info', text: `Новая заявка, ${CHANNELS[a.channel]} (${who(lead)})` });
      return autoAsk(next, a.id, a.now);
    }
    case 'client': {
      const next = setLead(s, a.leadId, (l) => ({
        ...l,
        status: l.status === 'asked' ? 'new' : l.status,
        reply: undefined,
        fields: l.status === 'sent' ? l.fields : merge(l.fields, parse(a.text, a.now).fields, l.locked),
        messages: [...l.messages, { from: 'client', text: a.text, at: a.now }],
      }));
      const lead = s.leads.find((l) => l.id === a.leadId);
      const deal = lead?.status === 'sent' ? s.deals.find((d) => d.id === lead.dealId) : undefined;
      if (!deal) return next;
      // Сделка уже в работе: пустые поля заполняем, остальное меняет менеджер. Само сообщение видно в истории.
      const fields = merge(parse(a.text, a.now).fields, deal.fields);
      const sum = worth(deal, fields, deal.fields.budget === undefined ? fields.budget : undefined);
      return run(setDeal({ ...next, jobs: rejob(next, deal, fields, a.now) }, deal.id, (d) => ({ ...d, fields, sum, log: [{ at: a.now, text: `Клиент написал: ${a.text.trim()}` }, ...d.log] })), { at: a.now, leadId: a.leadId, tone: 'info', text: `Новое сообщение по сделке № ${deal.num}` });
    }
    case 'say':
      return a.text.trim() ? setLead(s, a.leadId, (l) => ({ ...l, messages: [...l.messages, { from: 'manager', text: a.text.trim(), at: a.now }] })) : s;
    case 'ask':
      return ask(s, a.leadId, a.now, 'manager');
    case 'edit':
      return setLead(s, a.leadId, (l) =>
        l.status === 'sent' ? l : { ...l, fields: { ...l.fields, ...a.patch }, locked: [...new Set([...l.locked, ...(Object.keys(a.patch) as (keyof Fields)[])])] },
      );
    case 'send':
      return deliver(s, a.leadId, a.now, a.separate);
    case 'crm': {
      if (a.online === s.crmOnline) return s;
      let next = run({ ...s, crmOnline: a.online }, { at: a.now, tone: a.online ? 'ok' : 'wait', text: a.online ? 'CRM снова на связи' : 'CRM отключена' });
      if (!a.online) return next;
      // Старые заявки уходят первыми
      for (const l of [...next.leads].reverse()) if (l.status === 'queued') next = deliver(next, l.id, a.now);
      return next;
    }
    case 'move':
      return toStage(s, a.dealId, a.stage, a.now);
    case 'task':
      return setDeal(s, a.dealId, (d) => ({
        ...d,
        task: a.task,
        log: [{ at: a.now, text: a.task ? `Задача: ${a.task.text}` : `Выполнено: ${d.task?.text ?? 'задача'}` }, ...d.log],
      }));
    case 'note':
      return a.text.trim() ? setDeal(s, a.dealId, (d) => ({ ...d, log: [{ at: a.now, text: a.text.trim() }, ...d.log] })) : s;
    case 'offer': {
      const d = s.deals.find((x) => x.id === a.dealId);
      if (!d || !isOpen(d) || d.stage === 'make' || !d.fields.product || d.offer) return s;
      const sum = offerPrice(d);
      let next = d.stage === 'quote' ? s : toStage(s, d.id, 'quote', a.now);
      next = setDeal(next, d.id, (x) => ({ ...x, sum, stageSince: a.now, offer: { sentAt: a.now }, log: [{ at: a.now, text: `Клиенту отправлено предложение на ${rub(sum)}` }, ...x.log] }));
      next = setLead(next, d.leadId, (l) => ({ ...l, messages: [...l.messages, { from: 'manager', text: `${l.fields.name ? `${l.fields.name}, п` : 'П'}редложение готово: ${itemTitle(d.fields).toLowerCase()}, ${rub(sum)}. На странице можно выбрать дерево и согласиться.`, at: a.now, offer: d.id }] }));
      return run(next, { at: a.now, leadId: d.leadId, tone: 'info', text: `Отправлено предложение по сделке № ${d.num}` });
    }
    case 'offerSeen':
      return setDeal(s, a.dealId, (d) => (d.offer && !d.offer.seenAt ? { ...d, offer: { ...d.offer, seenAt: a.now }, log: [{ at: a.now, text: 'Клиент открыл предложение' }, ...d.log] } : d));
    case 'offerWood':
      return setDeal(s, a.dealId, (d) => {
        if (!d.offer || d.offer.acceptedAt || !isOpen(d) || d.stage === 'make' || (d.fields.material ?? 'oak') === a.material) return d;
        const next = { ...d, fields: { ...d.fields, material: a.material } };
        return { ...next, sum: offerPrice(next), log: [{ at: a.now, text: `Клиент выбрал ${materialById(a.material).title}, ${rub(offerPrice(next))}` }, ...d.log] };
      });
    case 'spec':
      // Менеджер примеряет дерево и количество. После согласия клиента или начала работы заказ уже не меняем.
      return setDeal(s, a.dealId, (d) => {
        if (!d.fields.product || !isOpen(d) || d.stage === 'make' || d.offer?.acceptedAt) return d;
        const fields = { ...d.fields, ...a.patch, qty: Math.min(99, Math.max(1, Math.round(a.patch.qty ?? d.fields.qty ?? 1) || 1)) };
        if (fields.qty === (d.fields.qty ?? 1) && fields.material === d.fields.material) return d;
        const next = { ...d, fields };
        return { ...next, sum: offerPrice(next), log: [{ at: a.now, text: `Новый расчёт: ${itemTitle(fields).toLowerCase()}, ${materialById(fields.material ?? 'oak').title}, ${rub(offerPrice(next))}` }, ...d.log] };
      });
    case 'accept': {
      const d = s.deals.find((x) => x.id === a.dealId);
      if (!d?.offer || d.offer.acceptedAt || !isOpen(d) || d.stage === 'make') return s;
      const next = toStage(setDeal(s, d.id, (x) => ({ ...x, sum: offerPrice(x), task: undefined, offer: { ...x.offer!, acceptedAt: a.now } })), d.id, 'make', a.now, `Клиент согласился, ${rub(offerPrice(d))}`);
      return run(next, { at: a.now, leadId: d.leadId, tone: 'ok', text: `Клиент согласовал сделку № ${d.num}, заказ встал в расписание цеха` });
    }
    case 'shift': {
      const jobs = shift(s.jobs, a.dealId, a.master, a.start, a.now);
      const was = s.jobs.find((j) => j.dealId === a.dealId);
      const job = jobs.find((j) => j.dealId === a.dealId);
      if (!was || !job || (was.master === job.master && was.start === job.start)) return s;
      return { ...setDeal(s, a.dealId, (d) => ({ ...d, log: [{ at: a.now, text: `Цех: ${MASTERS[job.master]} начнёт ${date(job.start, a.now)}, готово ${date(jobEnd(job), a.now)}` }, ...d.log] })), jobs };
    }
    case 'plan': {
      const jobs = planByDeadline(s.jobs, (id) => s.deals.find((d) => d.id === id)?.fields.deadline, a.now);
      const moved = jobs.filter((j) => { const was = s.jobs.find((x) => x.dealId === j.dealId); return was?.start !== j.start || was?.master !== j.master; }).length;
      return moved ? run({ ...s, jobs }, { at: a.now, tone: 'ok', text: `Расписание цеха собрано по срокам, переставлено заказов: ${moved}` }) : s;
    }
    case 'lose': {
      const d = s.deals.find((x) => x.id === a.dealId);
      if (!d) return s;
      const jobs = !a.reason && d.stage === 'make' ? place(s.jobs, d.id, workDays(d.fields), a.now) : s.jobs.filter((j) => j.dealId !== a.dealId);
      return setDeal({ ...s, jobs }, a.dealId, (d) => ({ ...d, lost: a.reason, log: [{ at: a.now, text: a.reason ? `Отказ: ${a.reason}` : 'Сделка возвращена в работу' }, ...d.log] }));
    }
    case 'rules':
      return { ...s, rules: { ...s.rules, ...a.patch } };
    case 'restore':
      return a.state;
  }
}

export interface Summary {
  open: number;
  money: number;
  waiting: Deal[];
  byStage: { id: StageId; title: string; count: number; sum: number }[];
  byChannel: { id: Channel; title: string; leads: number; deals: number }[];
  complete: number;
  leads: number;
  lost: { reason: string; count: number }[];
}
export function summary(s: State, now: number): Summary {
  const open = s.deals.filter(isOpen);
  const reasons = new Map<string, number>();
  for (const d of s.deals) if (d.lost) reasons.set(d.lost, (reasons.get(d.lost) ?? 0) + 1);
  return {
    open: open.length,
    money: open.reduce((t, d) => t + d.sum, 0),
    waiting: open.filter((d) => late(d, now, s.jobs)).sort((a, b) => a.stageSince - b.stageSince),
    byStage: STAGES.map(({ id, title }) => {
      const list = s.deals.filter((d) => d.stage === id && !d.lost);
      return { id, title, count: list.length, sum: list.reduce((t, d) => t + d.sum, 0) };
    }),
    byChannel: (Object.keys(CHANNELS) as Channel[]).map((id) => ({
      id,
      title: CHANNELS[id],
      leads: s.leads.filter((l) => l.channel === id).length,
      deals: s.leads.filter((l) => l.channel === id && l.status === 'sent').length,
    })),
    complete: s.leads.filter((l) => l.messages.filter((m) => m.from !== 'client').length === 0 && missing(l.fields).length === 0).length,
    leads: s.leads.length,
    lost: [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
  };
}

/** Что именно уходит в CRM. Номер заявки едет ключом повтора: второй такой же запрос сделку не создаст. */
export function payload(l: Lead) {
  const f = l.fields;
  return {
    headers: { 'Idempotency-Key': l.id },
    body: {
      channel: l.channel,
      client: { name: f.name ?? null, contact: f.contact ?? null },
      item: { product: f.product ?? null, qty: f.product ? (f.qty ?? 1) : null, material: f.material ?? null, size: f.size ?? null },
      budget: f.budget ?? null,
      deadline: f.deadline === undefined ? null : new Date(f.deadline - new Date(f.deadline).getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    },
  };
}

/** CSV для Excel: точка с запятой, BOM, защита от формул в тексте клиента. */
export function toCsv(list: Deal[], now: number) {
  const cell = (v: string | number) => {
    const t = String(v).replace(/\u00a0/g, ' ');
    const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
    return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = list.map((d) => [d.num, itemTitle(d.fields), itemDetails(d.fields), d.fields.name ?? '', d.fields.contact ?? '', d.sum, d.fields.deadline ? date(d.fields.deadline, now) : '', d.lost ? `Отказ: ${d.lost}` : stageTitle(d.stage), CHANNELS[d.channel]]);
  return '\ufeff' + [['Номер', 'Изделие', 'Параметры', 'Клиент', 'Контакт', 'Сумма, ₽', 'Срок', 'Этап', 'Канал'], ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
}
