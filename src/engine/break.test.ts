import { describe, expect, it } from 'vitest';
import { parse } from './parse';
import { ask } from './knowledge';

const NOW = new Date(2026, 11, 23, 12).getTime();
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();
const f = (t: string) => parse(t, NOW).fields;

describe('parse', () => {
  it('phone in parentheses without country code is not recognized', () => {
    expect(f('Нужен стол из дуба, до 80 тысяч, к 20 января. (900) 555-01-90, Иван').contact).toBe('+7 900 555-01-90');
  });
  it('phone with dots is not recognized', () => {
    expect(f('Нужен стол из дуба, до 80 тысяч, к 20 января. 8.900.555.01.90, Иван').contact).toBe('+7 900 555-01-90');
  });
  it('phone without leading 8 is not recognized', () => {
    expect(f('Нужен стол из дуба, до 80 тысяч, к 20 января. 900 555-01-90, Иван').contact).toBe('+7 900 555-01-90');
  });
  it('budget without currency unit is lost', () => {
    expect(f('Нужен стол из дуба, до 100 000, к 20 января. Анна, +7 900 555-01-72').budget).toBe(100000);
  });
  it('budget range without unit takes the lower bound', () => {
    expect(f('Нужен стол из дуба, бюджет 100 000-120 000, к 20 января. Анна, +7 900 555-01-72').budget).toBe(120000);
  });
  it('size with "см" between numbers loses the second dimension', () => {
    const s = f('Нужен стол из дуба 180 см на 90 см, до 80 тысяч, к 20 января. Анна, +7 900 555-01-72').size;
    expect(s).toContain('180');
    expect(s).toContain('90');
  });
  it('size in meters with decimals loses the first dimension', () => {
    const s = f('Нужен стол из дуба 1,8 на 0,9 м, до 80 тысяч, к 20 января. Анна, +7 900 555-01-72').size;
    expect(s).toContain('1,8');
    expect(s).toContain('0,9');
  });
  it('deadline "на конец марта" is not recognized', () => {
    expect(f('Нужен стол из дуба, до 80 тысяч, на конец марта. Анна, +7 900 555-01-72').deadline).toBe(day(2027, 3, 31));
  });
  it('deadline "на конец месяца" is not recognized', () => {
    expect(f('Нужен стол из дуба, до 80 тысяч, на конец месяца. Анна, +7 900 555-01-72').deadline).toBe(day(2026, 12, 31));
  });
  it('word "Доставка" at the end becomes the client name', () => {
    expect(f('Нужен стол из дуба 180 на 90, до 80 тысяч, к 20 января. Доставка').name).toBeUndefined();
  });
  it('negated material is taken as the material', () => {
    expect(f('Нужен стол не из дуба, а из ореха, до 80 тысяч, к 20 января. Анна, +7 900 555-01-72').material).toBe('walnut');
  });
  it('quantity after the product is ignored', () => {
    expect(f('Нужен обеденный стол из дуба, 4 шт, до 90 тысяч, к 20 января. Анна, +7 900 555-01-72').qty).toBe(4);
  });
});

describe('knowledge', () => {
  it('plainly covered: what furniture is made of', () => {
    const a = ask('Из чего сделана мебель?');
    expect(a?.doc.id).toBe('care');
    expect(a?.text).toMatch(/массивом/);
  });
  it('plainly covered: how to refresh coating', () => {
    const a = ask('Как обновить покрытие?');
    expect(a?.doc.id).toBe('care');
    expect(a?.text).toMatch(/Обновлять/);
  });
  it('uncovered: discounts get an unrelated warranty paragraph', () => {
    expect(ask('Есть ли у вас скидки на мебель?')).toBeNull();
  });
  it('uncovered: weekend work gets a materials paragraph', () => {
    expect(ask('Работаете ли вы по выходным?')).toBeNull();
  });
  it('uncovered: minimum order gets a cancellation paragraph', () => {
    expect(ask('Какой минимальный заказ?')).toBeNull();
  });
});
