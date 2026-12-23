import { describe, expect, it } from 'vitest';
import { missing, merge, parse } from './parse';

const NOW = new Date(2026, 11, 23, 12).getTime();
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();
const f = (t: string) => parse(t, NOW).fields;

describe('бюджет', () => {
  it.each([
    ['стол до 90 тысяч', 90000],
    ['стол, 90к', 90000],
    ['стол 85 000 ₽', 85000],
    ['стол 85000 руб.', 85000],
    ['стол, 60-80 тыс', 80000],
    ['стол от 60 до 80 тысяч', 80000],
    ['кровать, 1,2 млн', 1200000],
    ['бюджет 70000', 70000],
    ['бюджет: до 70 000', 70000],
    ['стол, 90 т.р.', 90000],
  ])('%s', (t, v) => expect(f(t).budget).toBe(v));

  it('цифры телефона не становятся бюджетом', () => {
    const r = f('Нужен стол, +7 900 555-01-72');
    expect(r.budget).toBeUndefined();
    expect(r.contact).toBe('+7 900 555-01-72');
  });
  it('телефон и бюджет в одном сообщении не смешиваются', () => {
    expect(f('8 (900) 555 01 72, до 90 тысяч')).toMatchObject({ contact: '+7 900 555-01-72', budget: 90000 });
    expect(f('стол 90 тысяч 89005550172')).toMatchObject({ contact: '+7 900 555-01-72', budget: 90000 });
  });
  it('размер, дата и количество не становятся бюджетом', () => {
    expect(f('стол 1800 на 900 мм к 15 февраля').budget).toBeUndefined();
    expect(f('4 табурета через 30 дней').budget).toBeUndefined();
  });
});

describe('срок', () => {
  it.each([
    ['к 20 января', day(2027, 1, 20)],
    ['до 28 декабря', day(2026, 12, 28)],
    ['к 1 декабря', day(2027, 12, 1)],
    ['до 15.02', day(2027, 2, 15)],
    ['до 15.02.2027', day(2027, 2, 15)],
    ['к концу февраля', day(2027, 2, 28)],
    ['к новому году', day(2026, 12, 31)],
    ['через 3 недели', day(2027, 1, 13)],
    ['за две недели', day(2027, 1, 6)],
    ['через месяц', day(2027, 1, 23)],
    ['к марту', day(2027, 3, 1)],
    ['к маю', day(2027, 5, 1)],
    ['в марте', day(2027, 3, 31)],
  ])('%s', (t, v) => expect(f(`стол ${t}`).deadline).toBe(v));

  it('месяц прибавляется без перескока через короткий февраль', () => {
    expect(parse('через месяц', new Date(2027, 0, 31, 9).getTime()).fields.deadline).toBe(day(2027, 2, 28));
  });
  it('«до 90 тысяч» и несуществующая дата не становятся сроком', () => {
    expect(f('до 90 тысяч').deadline).toBeUndefined();
    expect(f('к 31 февраля').deadline).toBeUndefined();
    expect(f('до 45.18').deadline).toBeUndefined();
  });
});

describe('изделие, материал, имя', () => {
  it.each([
    ['нужен обеденный стол', 'table', 1],
    ['нужен рабочий стол', 'desk', 1],
    ['4 табурета', 'stool', 4],
    ['два больших кресла', 'armchair', 2],
    ['6 дубовых табуретов', 'stool', 6],
    ['книжную полку', 'shelf', 1],
    ['скамейку', 'bench', 1],
  ])('%s', (t, id, qty) => expect(f(t)).toMatchObject({ product: id, qty }));
  it('«столько» и «столешница» не считаются столом', () => {
    expect(f('столько всего').product).toBeUndefined();
    expect(f('столешница').product).toBeUndefined();
  });
  it('материал', () => {
    expect(f('дубовый стол').material).toBe('oak');
    expect(f('из ореха').material).toBe('walnut');
    expect(f('табуреты, ясень').material).toBe('ash');
  });
  it.each([
    ['Меня зовут Анна, нужен стол', 'Анна'],
    ['Нужен стол. С уважением, Глеб', 'Глеб'],
    ['Нужен стол. Марина, +7 900 555-01-37', 'Марина'],
    ['Это Тимур, хочу кресло', 'Тимур'],
    ['Привет! Это снова Тимур, @timur_home', 'Тимур'],
    ['4 табурета. Телефон 8 900 555-01-90, Кирилл', 'Кирилл'],
  ])('%s', (t, n) => expect(f(t).name).toBe(n));
  it('приветствие не становится именем', () => expect(f('Здравствуйте, нужен стол. Спасибо').name).toBeUndefined());
});

describe('маркеры и дополнение', () => {
  it('маркеры не пересекаются и указывают на исходный текст', () => {
    const t = 'Нужен обеденный стол из дуба, 180 на 90. Бюджет до 90 тысяч, к 30 января. Анна, +7 900 555-01-72';
    const { marks } = parse(t, NOW);
    expect(marks.map((m) => [m.kind, t.slice(m.start, m.end)])).toEqual([
      ['product', 'обеденный стол'], ['material', 'из дуба'], ['size', '180 на 90'], ['budget', 'Бюджет до 90 тысяч'],
      ['deadline', 'к 30 января'], ['name', 'Анна'], ['contact', '+7 900 555-01-72'],
    ]);
    for (let i = 1; i < marks.length; i++) expect(marks[i].start).toBeGreaterThanOrEqual(marks[i - 1].end);
  });
  it('пустая строка и мусор не ломают разбор', () => {
    for (const t of ['', '   ', '🙂🙂', '<script>alert(1)</script>', '9'.repeat(4000), 'до '.repeat(2000)]) expect(() => parse(t, NOW)).not.toThrow();
    expect(missing(f(''))).toEqual(['product', 'budget', 'deadline', 'contact']);
  });
  it('ответ клиента дополняет заявку, но не трогает правку менеджера', () => {
    const base = { ...f('кровать из дуба'), budget: 110000 };
    const next = merge(base, f('до 120 тысяч, к 30 января'), ['budget']);
    expect(next).toMatchObject({ product: 'bed', budget: 110000, deadline: day(2027, 1, 30), qty: 1 });
  });
});
