import { type ProductId } from './catalog';
import { isOpen, itemTitle, late, twin, type Action, type State } from './crm';
import { days, plural } from './format';
import { missing } from './parse';
import { overdue } from './shop';
import { workHour } from './seed';

type Do = Action extends infer T ? (T extends { now: number } ? Omit<T, 'now'> : never) : never;
export interface Todo {
  id: string;
  /** Заявка или сделка, о которой речь */
  about?: string;
  /** Чем меньше, тем раньше в списке */
  rank: number;
  product?: ProductId;
  title: string;
  why: string;
  button: string;
  run: Do[];
  to?: string;
  /** Деньги, которые зависят от этого шага */
  sum?: number;
}

const GAP = { product: 'изделие', budget: 'бюджет', deadline: 'срок', contact: 'контакт' };

/** Список дел на сегодня. Ничего не хранит: собирается из заявок, сделок и цеха, поэтому устареть не может. */
export function todo(s: State, now: number): Todo[] {
  const out: Todo[] = [];
  const queued = s.leads.filter((l) => l.status === 'queued');
  if (!s.crmOnline) out.push({ id: 'crm', rank: 0, title: 'CRM не отвечает', why: queued.length ? `${queued.length} ${plural(queued.length, 'заявка ждёт', 'заявки ждут', 'заявок ждут')} отправки, ничего не потеряно` : 'Новые заявки подождут в очереди', button: 'Подключить', run: [{ type: 'crm', online: true }] });

  for (const l of s.leads) {
    if (l.status !== 'new') continue;
    const who = l.fields.name ?? l.fields.contact ?? 'Новый клиент';
    const base = { id: l.id, about: l.id, product: l.fields.product, title: `${who}: ${itemTitle(l.fields).toLowerCase()}`, to: `inbox/${l.id}`, sum: l.fields.budget };
    const gaps = missing(l.fields);
    const same = s.rules.dedupe ? twin(s, l) : undefined;
    if (same) out.push({ ...base, rank: 2, why: `Клиент уже есть в сделке № ${same.num}`, button: 'Дополнить сделку', run: [{ type: 'send', leadId: l.id }] });
    else if (gaps.length) out.push({ ...base, rank: 3, why: `Не хватает: ${gaps.map((k) => GAP[k]).join(', ')}`, button: 'Спросить клиента', run: [{ type: 'ask', leadId: l.id }] });
    else out.push({ ...base, rank: 2, why: 'Все данные на месте', button: 'Взять в работу', run: [{ type: 'send', leadId: l.id }] });
  }

  for (const d of s.deals) {
    if (!isOpen(d) || d.stage === 'make') continue;
    const base = { id: d.id, about: d.id, product: d.fields.product, title: `${d.fields.name ?? 'Клиент'}: ${itemTitle(d.fields).toLowerCase()}`, to: `deals/${d.id}`, sum: d.sum };
    if (d.task && d.task.due < now) out.push({ ...base, id: `${d.id}:task`, rank: 1, why: `Просрочено: ${d.task.text.toLowerCase()}`, button: 'Сделано', run: [{ type: 'task', dealId: d.id }] });
    else if (!late(d, now)) continue;
    else if (d.stage === 'quote' && !d.offer && d.fields.product) out.push({ ...base, rank: 1, why: 'Расчёт стоит дольше суток', button: 'Отправить предложение', run: [{ type: 'offer', dealId: d.id }] });
    else if (d.stage === 'measure') out.push({ ...base, rank: 4, why: 'Замер затянулся', button: 'Перейти к расчёту', run: [{ type: 'move', dealId: d.id, stage: 'quote' }] });
    else if (d.stage === 'new') out.push({ ...base, rank: 4, why: 'Сделку пока никто не начал', button: 'Назначить замер', run: [{ type: 'move', dealId: d.id, stage: 'measure' }, { type: 'task', dealId: d.id, task: { text: 'Приехать на замер', due: workHour(now, 1, 12) } }] });
    else out.push({ ...base, rank: 4, why: 'Клиент молчит больше суток', button: 'Позвонить завтра', run: [{ type: 'move', dealId: d.id, stage: 'measure' }, { type: 'move', dealId: d.id, stage: 'quote' }, { type: 'task', dealId: d.id, task: { text: 'Позвонить клиенту', due: workHour(now, 1, 11) } }] });
  }

  const behind = s.jobs.filter((j) => overdue(j, s.deals.find((d) => d.id === j.dealId)?.fields.deadline));
  if (behind.length) {
    const d = s.deals.find((x) => x.id === behind[0].dealId)!;
    out.push({ id: 'shop', about: d.id, rank: 1, product: d.fields.product, title: `Цех не успевает: ${itemTitle(d.fields).toLowerCase()}`, why: `Опоздание ${days(overdue(behind[0], d.fields.deadline))}`, sum: d.sum, button: 'Открыть цех', run: [], to: 'shop' });
  }
  return out.sort((a, b) => a.rank - b.rank || (b.sum ?? 0) - (a.sum ?? 0));
}
