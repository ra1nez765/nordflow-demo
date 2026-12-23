import { describe, expect, it } from 'vitest';
import { check, draft, late, question, reduce, summary, toCsv, type State } from './crm';
import { INCOMING, EXAMPLES, seed } from './seed';
import { missing, parse } from './parse';

const NOW = new Date(2026, 11, 23, 12).getTime();
const FULL = 'Обеденный стол из дуба, до 90 тысяч, к 30 января. Анна, +7 900 555-01-99';
const empty = (): State => ({ ...seed(NOW), leads: [], deals: [], runs: [] });
const receive = (s: State, id: string, text = FULL) => reduce(s, { type: 'receive', id, channel: 'telegram', text, now: NOW });
const send = (s: State, leadId: string, separate = false) => reduce(s, { type: 'send', leadId, now: NOW, separate });

describe('передача в CRM', () => {
  it('повторное нажатие не создаёт вторую сделку', () => {
    const s = send(send(send(receive(empty(), 'a'), 'a'), 'a'), 'a');
    expect(s.deals).toHaveLength(1);
  });
  it('при сбое заявка ждёт и уходит ровно один раз', () => {
    let s = reduce(receive(empty(), 'a'), { type: 'crm', online: false, now: NOW });
    s = send(send(s, 'a'), 'a');
    expect(s.deals).toHaveLength(0);
    expect(s.leads[0].status).toBe('queued');
    s = reduce(s, { type: 'crm', online: true, now: NOW });
    s = send(s, 'a');
    expect(s.deals).toHaveLength(1);
    expect(s.leads[0].status).toBe('sent');
  });
  it('очередь уходит в порядке поступления', () => {
    let s = receive(empty(), 'a');
    s = receive(s, 'b', 'Кровать, 120к, к 1 марта, b@example.com');
    s = reduce(s, { type: 'crm', online: false, now: NOW });
    s = send(send(s, 'b'), 'a');
    s = reduce(s, { type: 'crm', online: true, now: NOW });
    expect([...s.deals].sort((x, y) => x.num - y.num).map((d) => d.leadId)).toEqual(['a', 'b']);
  });
  it('одно и то же входящее не принимается дважды', () => expect(receive(receive(empty(), 'a'), 'a').leads).toHaveLength(1));
  it('знакомый контакт дополняет сделку, а по желанию создаёт отдельную', () => {
    const s = receive(send(receive(empty(), 'a'), 'a'), 'b', 'Давайте два обеденных стола, 170к, 8 900 555 01 99');
    expect(send(s, 'b').deals[0]).toMatchObject({ sum: 170000, senior: true, fields: { product: 'table', qty: 2 } });
    expect(send(s, 'b').deals).toHaveLength(1);
    expect(send(s, 'b', true).deals).toHaveLength(2);
    expect(send({ ...s, rules: { ...s.rules, dedupe: false } }, 'b').deals).toHaveLength(2);
  });
  it('другое изделие того же клиента не затирает старую сделку', () => {
    const s = send(receive(send(receive(empty(), 'a'), 'a'), 'b', 'Ещё скамья, 40к, 8 900 555 01 99'), 'b');
    expect(s.deals.map((d) => [d.fields.product, d.sum])).toEqual([['bench', 40000], ['table', 90000]]);
  });
  it('уточняющий вопрос не выбивает заявку из очереди', () => {
    let s = reduce(receive(empty(), 'a', 'Стеллаж, 50к, a@example.com'), { type: 'crm', online: false, now: NOW });
    s = reduce(send(s, 'a'), { type: 'ask', leadId: 'a', now: NOW });
    s = reduce(s, { type: 'crm', online: true, now: NOW });
    expect(s.deals).toHaveLength(1);
  });
  it('ответ клиента после отправки попадает в сделку', () => {
    let s = send(receive(empty(), 'a', 'Стеллаж, a@example.com, до 60к'), 'a');
    s = reduce(s, { type: 'client', leadId: 'a', text: 'Нужен к 1 марта, бюджет 70 тысяч', now: NOW });
    expect(s.deals[0].fields.deadline).toBeDefined();
    expect(s.deals[0].sum).toBe(60000);
    expect(s.deals[0].log[0].text).toContain('Нужен к 1 марта');
  });
  it('закрытая сделка не поглощает новую заявку того же клиента', () => {
    let s = send(receive(empty(), 'a'), 'a');
    s = reduce(s, { type: 'move', dealId: 'd-a', stage: 'done', now: NOW });
    expect(send(receive(s, 'b'), 'b').deals).toHaveLength(2);
  });
  it('крупная сделка уходит старшему, порог настраивается', () => {
    const s = receive(empty(), 'a');
    expect(send(s, 'a').deals[0].senior).toBe(false);
    expect(send(reduce(s, { type: 'rules', patch: { seniorFrom: 80000 }, now: NOW }), 'a').deals[0].senior).toBe(true);
  });
});

describe('переписка', () => {
  it('спрашивает только о том, чего нет', () => {
    const q = question(parse('Кровать из дуба, sveta@example.com', NOW).fields);
    expect(q).toContain('бюджет');
    expect(q).toContain('к какой дате');
    expect(q).not.toContain('связаться');
    expect(question(parse(FULL, NOW).fields)).toBe('');
  });
  it('правило уточняет само, ответ клиента закрывает пробелы', () => {
    let s = reduce(empty(), { type: 'rules', patch: { askMissing: true }, now: NOW });
    s = receive(s, 'a', 'Кровать, sveta@example.com');
    expect(s.leads[0].status).toBe('asked');
    s = reduce(s, { type: 'client', leadId: 'a', text: 'до 120 тысяч, к 1 марта', now: NOW });
    expect(missing(s.leads[0].fields)).toEqual([]);
    expect(s.leads[0].status).toBe('new');
  });
  it('черновик честно предупреждает о сроке и предлагает дешевле', () => {
    const t = draft(parse('Стеллаж из дуба, до 42 тысяч, к 28 декабря', NOW).fields, NOW);
    expect(t).toContain('не успеем');
    expect(t).toContain('ясень');
  });
  it('сверка с прайсом и сроком', () => {
    expect(check(parse(FULL, NOW).fields, NOW).map((c) => c.ok)).toEqual([true, true]);
    expect(check(parse('Стеллаж из ореха до 55 тыс, к 28 декабря', NOW).fields, NOW).map((c) => c.ok)).toEqual([false, false]);
  });
});

describe('доска и сводка', () => {
  it('перенос пишется в историю, на тот же этап не пишется', () => {
    let s = send(receive(empty(), 'a'), 'a');
    const n = s.deals[0].log.length;
    s = reduce(s, { type: 'move', dealId: 'd-a', stage: 'new', now: NOW });
    expect(s.deals[0].log).toHaveLength(n);
    s = reduce(s, { type: 'move', dealId: 'd-a', stage: 'quote', now: NOW });
    expect(s.deals[0]).toMatchObject({ stage: 'quote', stageSince: NOW });
    expect(s.deals[0].log).toHaveLength(n + 1);
  });
  it('стартовые данные согласованы между собой', () => {
    const s = seed(NOW);
    const r = summary(s, NOW);
    expect(s.leads.slice(3).every((l) => missing(l.fields).length === 0)).toBe(true);
    expect(r.byStage.reduce((t, x) => t + x.count, 0)).toBe(s.deals.filter((d) => !d.lost).length);
    expect(r.money).toBe(r.byStage.filter((x) => x.id !== 'done').reduce((t, x) => t + x.sum, 0));
    expect(r.waiting.length).toBeGreaterThan(0);
    expect(s.deals.every((d) => !d.lost || !late(d, NOW))).toBe(true);
    expect(new Set(s.deals.map((d) => d.num)).size).toBe(s.deals.length);
  });
  it('примеры разбираются полностью или имеют готовый ответ клиента', () => {
    for (const t of EXAMPLES(NOW)) expect(missing(parse(t, NOW).fields), t).toEqual([]);
    for (const m of INCOMING(NOW)) {
      const all = { ...parse(m.text, NOW).fields, ...(m.reply ? parse(m.reply, NOW).fields : {}) };
      expect(missing({ ...all, product: parse(m.text, NOW).fields.product }), m.text).toEqual([]);
    }
  });
  it('стартовые данные корректны в любой день года', () => {
    for (let i = 0; i < 366; i += 5) {
      const now = new Date(2027, 0, 1 + i, 23, 30).getTime();
      expect(seed(now).leads.slice(3).every((l) => missing(l.fields).length === 0), new Date(now).toString()).toBe(true);
    }
  });
  it('CSV не даёт тексту клиента стать формулой', () => {
    const s = send(receive(empty(), 'a'), 'a');
    s.deals[0].fields = { ...s.deals[0].fields, name: '=1+1', contact: 'a;"b"' };
    const csv = toCsv(s.deals, NOW);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain('"a;""b"""');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });
});
