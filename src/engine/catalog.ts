/** Прайс мастерской. Отсюда берут цифры и расчёт, и документы базы знаний, поэтому разойтись они не могут. */
export type ProductId = 'table' | 'desk' | 'shelf' | 'armchair' | 'dresser' | 'bench' | 'bed' | 'stool';
export type MaterialId = 'oak' | 'walnut' | 'ash';

export interface Product {
  id: ProductId;
  title: string;
  /** «из чего»: для фраз вида «на обеденный стол» */
  accusative: string;
  price: number;
  days: number;
  color: string;
  /** Тёмный фон: текст поверх него белый */
  dark: boolean;
  stem: RegExp;
}

export const PRODUCTS: Product[] = [
  { id: 'desk', title: 'Рабочий стол', accusative: 'рабочий стол', price: 54000, days: 18, color: '#8fb7e8', dark: false, stem: /(?:рабоч|письменн|компьютерн)[а-яё]*\s+стол(?:а|у|ы|ов|ом|е|ик[а-яё]*)?(?![а-яё])/i },
  { id: 'table', title: 'Обеденный стол', accusative: 'обеденный стол', price: 68000, days: 21, color: '#e4573d', dark: true, stem: /(?:(?:обеденн|кухонн|больш|кругл)[а-яё]*\s+)?стол(?:а|у|ы|ов|ом|е|ик[а-яё]*)?(?![а-яё])/i },
  { id: 'shelf', title: 'Стеллаж', accusative: 'стеллаж', price: 46000, days: 16, color: '#f2b632', dark: false, stem: /стел+аж[а-яё]*|книжн[а-яё]*\s+полк[а-яё]*/i },
  { id: 'armchair', title: 'Кресло', accusative: 'кресло', price: 62000, days: 28, color: '#2e5bd7', dark: true, stem: /крес(?:л[а-яё]*|ел)(?![а-яё])/i },
  { id: 'dresser', title: 'Комод', accusative: 'комод', price: 72000, days: 24, color: '#9cc5a9', dark: false, stem: /комод[а-яё]*/i },
  { id: 'bench', title: 'Скамья', accusative: 'скамью', price: 32000, days: 12, color: '#f0a7a0', dark: false, stem: /скам(?:ья|ью|ьи|ей|ейк[а-яё]*)|банкетк[а-яё]*/i },
  { id: 'bed', title: 'Кровать', accusative: 'кровать', price: 98000, days: 30, color: '#e9c9a6', dark: false, stem: /кроват[а-яё]*/i },
  { id: 'stool', title: 'Табурет', accusative: 'табурет', price: 14000, days: 10, color: '#24685a', dark: true, stem: /табурет[а-яё]*/i },
];

export const MATERIALS: { id: MaterialId; title: string; of: string; factor: number; stem: RegExp }[] = [
  { id: 'oak', title: 'дуб', of: 'из дуба', factor: 1, stem: /(?<![а-яё])(?:из\s+)?дуб(?:а|ов[а-яё]*)?(?![а-яё])/i },
  { id: 'walnut', title: 'орех', of: 'из ореха', factor: 1.25, stem: /(?<![а-яё])(?:из\s+)?орех(?:а|ов[а-яё]*)?(?![а-яё])/i },
  { id: 'ash', title: 'ясень', of: 'из ясеня', factor: 0.9, stem: /(?<![а-яё])(?:из\s+)?ясен(?:ь|я|ев[а-яё]*)(?![а-яё])/i },
];

export const productById = (id: ProductId) => PRODUCTS.find((p) => p.id === id)!;
export const materialById = (id: MaterialId) => MATERIALS.find((m) => m.id === id)!;

const DAY = 86_400_000;
/** Каждое следующее изделие в партии добавляет к сроку три дня. */
export const EXTRA_DAYS = 3;

export function quote(id: ProductId, qty = 1, material: MaterialId = 'oak') {
  const p = productById(id);
  const price = Math.round((p.price * materialById(material).factor * qty) / 500) * 500;
  return { price, days: p.days + (qty - 1) * EXTRA_DAYS };
}

/** Самый ранний день готовности, начало суток по местному времени. */
export function readyBy(days: number, now: number) {
  const d = new Date(now + days * DAY);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
