import { MATERIALS, PRODUCTS, type MaterialId, type ProductId } from './catalog';

export type Kind = 'name' | 'contact' | 'product' | 'material' | 'size' | 'budget' | 'deadline';

/** Отрезок исходного текста, из которого взято поле. По нему рисуется маркер. */
export interface Mark {
  kind: Kind;
  start: number;
  end: number;
}

export interface Fields {
  name?: string;
  contact?: string;
  product?: ProductId;
  qty?: number;
  material?: MaterialId;
  size?: string;
  budget?: number;
  /** Начало дня, к которому нужен заказ */
  deadline?: number;
}

export interface Parsed {
  fields: Fields;
  marks: Mark[];
}

const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const MONTH = '(январ[а-яё]*|феврал[а-яё]*|март[а-яё]*|апрел[а-яё]*|ма[йяюе]|июн[а-яё]*|июл[а-яё]*|август[а-яё]*|сентябр[а-яё]*|октябр[а-яё]*|ноябр[а-яё]*|декабр[а-яё]*)(?![а-яё])';
const NUMERALS: Record<string, number> = {
  один: 1, одну: 1, одна: 1, два: 2, две: 2, пару: 2, пара: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10,
};
const NUM_WORD = Object.keys(NUMERALS).join('|');
const NOT_NAMES = /^(здравствуйте|добрый|доброе|доброго|привет|приветствую|день|вечер|утро|нужен|нужна|нужно|нужны|хочу|хотим|ищу|можно|мне|нам|сколько|спасибо|срочно|заказ|подскажите|есть|интересует|бюджет|срок|телефон|тел|почта|номер|контакт|пишите|звоните|мой|жду|адрес|москва|доставка|сборка|размер|самовывоз|подъём|подъем|цвет|материал|и|ещё|еще|желательно|хотелось|интересно)$/i;

const monthIndex = (word: string) => {
  const w = word.toLowerCase();
  // «ма» совпало бы и с «март», поэтому май проверяется последним
  const i = MONTHS.findIndex((m, n) => n !== 4 && w.startsWith(m));
  return i >= 0 ? i : 4;
};

const startOfDay = (d: Date) => {
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Прошедшая дата без года означает следующий год. */
function nextDate(month: number, day: number | 'last', now: number) {
  const today = startOfDay(new Date(now));
  let year = new Date(now).getFullYear();
  const make = () => (day === 'last' ? new Date(year, month + 1, 0) : new Date(year, month, day));
  if (day !== 'last' && new Date(2028, month, day).getMonth() !== month) return undefined;
  if (startOfDay(make()) < today) year += 1;
  return startOfDay(make());
}

const plus = (now: number, n: number, unit: string) => {
  const d = new Date(now);
  if (/^мес/i.test(unit)) {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  } else d.setDate(d.getDate() + n * (/^нед/i.test(unit) ? 7 : 1));
  return startOfDay(d);
};

const amount = (raw: string, unit = '') => {
  const n = parseFloat(raw.replace(/[\s\u00a0]/g, '').replace(',', '.'));
  if (/^млн|^миллион/i.test(unit)) return Math.round(n * 1e6);
  if (/^(к|k|т|тыс)/i.test(unit)) return Math.round(n * 1000);
  return Math.round(n);
};

/**
 * Разбирает свободный текст клиента по правилам, без языковой модели.
 * Порядок важен: найденный отрезок «закрашивается», и следующие правила его не видят.
 * Поэтому цифры телефона или размера не могут стать бюджетом.
 */
export function parse(text: string, now = Date.now()): Parsed {
  const fields: Fields = {};
  const marks: Mark[] = [];
  let rest = text;

  const take = (kind: Kind | null, start: number, length: number) => {
    const raw = text.slice(start, start + length);
    const lead = raw.length - raw.trimStart().length;
    const tail = raw.length - raw.trimEnd().length;
    if (kind) marks.push({ kind, start: start + lead, end: start + length - tail });
    rest = rest.slice(0, start) + '\u0001'.repeat(length) + rest.slice(start + length);
  };

  // 1. Контакты: все закрываем от следующих правил, первым показываем телефон, затем Telegram и почту
  const contacts: { value: string; start: number; length: number; order: number }[] = [];
  const collect = (re: RegExp, order: number, value: (m: RegExpMatchArray) => string | undefined) => {
    for (const m of rest.matchAll(re)) {
      const v = value(m);
      if (!v) continue;
      contacts.push({ value: v, start: m.index!, length: m[0].length, order });
      rest = rest.slice(0, m.index!) + '\u0001'.repeat(m[0].length) + rest.slice(m.index! + m[0].length);
    }
  };
  collect(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, 2, (m) => m[0].toLowerCase());
  collect(/(?<![\w@])@[a-zA-Z]\w{3,31}/g, 1, (m) => m[0]);
  collect(/(?<![\d.])(?:\+7|7|8)[\s.\-(]*\d{3}[\s.\-)]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?!\d)/g, 0, (m) => {
    const d = m[0].replace(/\D/g, '');
    return d.length === 11 ? `+7 ${d.slice(1, 4)} ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9)}` : undefined;
  });
  // Без восьмёрки: «(900) 555-01-90», «900 555-01-90». Группы 3-3-2-2 с девяткой в начале суммой быть не могут
  collect(/(?<![\d.])\(?9\d{2}\)?[\s.-]+\d{3}[\s.-]\d{2}[\s.-]\d{2}(?!\d)/g, 0, (m) => {
    const d = m[0].replace(/\D/g, '');
    return `+7 ${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8)}`;
  });
  if (contacts.length) {
    const main = [...contacts].sort((a, b) => a.order - b.order || a.start - b.start)[0];
    fields.contact = main.value;
    for (const c of contacts) take('contact', c.start, c.length);
  }

  // 2. Размеры
  const DIM = '(\\d+(?:[.,]\\d+)?)\\s*(см|мм|м(?![а-яё]))?';
  const BY = '\\s*(?:на|[xх×*])\\s*';
  const size = rest.match(new RegExp(`(?<![\\d.,])${DIM}${BY}${DIM}(?:${BY}${DIM})?(?!\\d)`, 'i'));
  if (size) {
    const nums = [size[1], size[3], size[5]].filter(Boolean);
    const max = Math.max(...nums.map((n) => parseFloat(n.replace(',', '.'))));
    const unit = (size[6] ?? size[4] ?? size[2])?.toLowerCase() ?? (max >= 500 ? 'мм' : max < 10 ? 'м' : 'см');
    // «4 на 5» без единиц слишком похоже на что угодно
    if (max >= 10 || size[2] || size[4] || size[6] || nums.some((n) => /[.,]/.test(n))) {
      fields.size = `${nums.join(' × ')} ${unit}`;
      take('size', size.index!, size[0].length);
    }
  }
  for (const m of rest.matchAll(/(?<!\d)\d+(?:[.,]\d+)?\s*(?:см|мм|метр[а-яё]*|м)(?![а-яё])/gi)) {
    if (!fields.size) {
      fields.size = m[0].replace(/\s+/g, ' ');
      take('size', m.index!, m[0].length);
    } else take(null, m.index!, m[0].length);
  }

  // 3. Срок: раньше бюджета, чтобы «до 15 февраля» не стало суммой
  const setDeadline = (m: RegExpMatchArray | null, value: (m: RegExpMatchArray) => number | undefined) => {
    if (!m || fields.deadline) return;
    const v = value(m);
    if (v === undefined) return;
    fields.deadline = v;
    take('deadline', m.index!, m[0].length);
  };
  setDeadline(rest.match(new RegExp(`(?:(?<![а-яё])(?:к|до|на)\\s+)?(?<!\\d)(\\d{1,2})(?:-?(?:го|му))?\\s+${MONTH}`, 'i')), (m) => nextDate(monthIndex(m[2]), Number(m[1]), now));
  setDeadline(rest.match(/(?<![а-яё])(?:к|до)\s+(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?(?![\d.]*\d|\s*(?:тыс|млн|к(?![а-яё])|т\.?\s*р))/i), (m) => {
    const [day, month] = [Number(m[1]), Number(m[2]) - 1];
    if (month < 0 || month > 11 || day < 1) return undefined;
    if (!m[3]) return nextDate(month, day, now);
    const d = new Date(Number(m[3]) + (m[3].length === 2 ? 2000 : 0), month, day);
    return d.getMonth() === month ? startOfDay(d) : undefined;
  });
  setDeadline(rest.match(/(?<![а-яё])(?:к|до)\s+нов(?:ому|ого)\s+год[уа]/i), () => nextDate(11, 31, now));
  setDeadline(rest.match(new RegExp(`(?<![а-яё])(?:к|до|в|на)\\s+(кон(?:ец|ц[ауе])|середин[аыуе]|начал[аоуе])\\s+${MONTH}`, 'i')), (m) =>
    nextDate(monthIndex(m[2]), /^к/i.test(m[1]) ? 'last' : /^с/i.test(m[1]) ? 15 : 5, now),
  );
  setDeadline(rest.match(/(?<![а-яё])(?:к|до|в|на)\s+кон(?:ец|ц[ауе])\s+(?:этого\s+)?месяца/i), () => {
    const d = new Date(now);
    return startOfDay(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  });
  setDeadline(rest.match(new RegExp(`(?<![а-яё])(?:через|за|в течение)\\s+(?:(\\d{1,2}|${NUM_WORD}|полтора)\\s+)?(дн[а-яё]*|день|недел[а-яё]*|месяц[а-яё]*)`, 'i')), (m) => {
    if (/^полтора$/i.test(m[1] ?? '')) return /^мес/i.test(m[2]) ? plus(now, 45, 'дней') : undefined;
    return plus(now, m[1] ? (NUMERALS[m[1].toLowerCase()] ?? Number(m[1])) : 1, m[2]);
  });
  setDeadline(rest.match(new RegExp(`(?<![а-яё])(к|до|в)\\s+${MONTH}`, 'i')), (m) =>
    nextDate(monthIndex(m[2]), /^в$/i.test(m[1]) ? 'last' : 1, now),
  );

  // 4. Бюджет: сначала вилка, потом число с единицей, потом число после слова «бюджет»
  const UNIT = '(млн|миллион[а-яё]*|тыс[а-яё]*\\.?|т\\.?\\s?р\\.?|[кk](?![а-яёa-z]))';
  const RUB = '(?:\\s*(?:₽|руб[а-яё]*\\.?|р\\.?(?![а-яё])))';
  const NUM = '(\\d{1,3}(?:[\\s\\u00a0]\\d{3})+|\\d+(?:[.,]\\d+)?)';
  const PRE = '(?:(?:бюджет[а-яё]*|до|от|около|примерно|максимум|порядка)[\\s:–—-]*){0,3}';
  const money: [RegExp, (m: RegExpMatchArray) => number][] = [
    [new RegExp(`${PRE}${NUM}\\s*${UNIT}?\\s*(?:-|–|—|до)\\s*${NUM}\\s*${UNIT}${RUB}?`, 'i'), (m) => amount(m[3], m[4])],
    [new RegExp(`${PRE}${NUM}\\s*(?:-|–|—|до)\\s*${NUM}${RUB}`, 'i'), (m) => amount(m[2])],
    [new RegExp(`${PRE}${NUM}\\s*${UNIT}${RUB}?`, 'i'), (m) => amount(m[1], m[2])],
    [new RegExp(`${PRE}${NUM}${RUB}`, 'i'), (m) => amount(m[1])],
    // Без единиц: вилка или «до 100 000». Размеры, даты и телефоны к этому шагу уже закрыты
    [new RegExp(`${PRE}(\\d{2,3}[\\s\\u00a0]?000)\\s*(?:-|–|—|до)\\s*(\\d{2,3}[\\s\\u00a0]?000)(?!\\d)`, 'i'), (m) => amount(m[2])],
    [/(?<![а-яё])(?:до|около|примерно|максимум|порядка)\s+(\d{2,3}[\s\u00a0]?000)(?!\d)/i, (m) => amount(m[1])],
    [new RegExp(`бюджет[а-яё]*[\\s:–—-]*(?:(?:до|около|примерно|максимум)\\s+)?${NUM}(?!\\d)`, 'i'), (m) => amount(m[1])],
  ];
  for (const [re, value] of money) {
    const m = rest.match(re);
    if (!m) continue;
    const v = value(m);
    if (v < 1000 || v > 100_000_000) continue;
    fields.budget = v;
    take('budget', m.index!, m[0].length);
    break;
  }

  // 5. Изделие и количество
  const found = PRODUCTS.map((p) => ({ p, m: rest.match(p.stem) })).filter((x) => x.m);
  if (found.length) {
    // «Рабочий стол» стоит в каталоге раньше просто «стола», поэтому при совпадении места побеждает точное название
    const { p, m } = found.sort((a, b) => a.m!.index! - b.m!.index! || b.m![0].length - a.m![0].length)[0];
    let start = m!.index!;
    let length = m![0].length;
    fields.product = p.id;
    const before = rest.slice(0, start).match(new RegExp(`(?<![а-яё\\d])(\\d{1,2}|${NUM_WORD})\\s+(?:[а-яё]+(?:ых|их|ые|ую|ый|ая)\\s+)?$`, 'i'));
    if (before) {
      const n = NUMERALS[before[1].toLowerCase()] ?? Number(before[1]);
      if (n >= 1) {
        fields.qty = n;
        length += start - before.index!;
        start = before.index!;
      }
    }
    if (!fields.qty) {
      const pcs = rest.match(/(?<!\d)(\d{1,2})\s*(?:шт[а-яё]*\.?)(?![а-яё])/i);
      if (pcs && Number(pcs[1]) > 0) {
        fields.qty = Number(pcs[1]);
        take('product', pcs.index!, pcs[0].length);
      }
    }
    fields.qty ??= 1;
    take('product', start, length);
  }

  // 6. Материал
  for (const mt of MATERIALS) {
    const m = rest.match(mt.stem);
    if (!m || /(?<![а-яё])не\s+$/i.test(rest.slice(0, m.index!))) continue;
    fields.material = mt.id;
    take('material', m.index!, m[0].length);
    break;
  }

  // 7. Имя
  const NAME = '([А-ЯЁ][а-яё]{1,19})';
  // Подпись перед контактом: «Анна, +7 900 …»
  const signed = contacts
    .map((c) => rest.slice(0, c.start).match(new RegExp(`(?:^|[.!?,\\n]\\s*)${NAME}\\s*[,.:]?\\s*$`)))
    .find((m) => m && !NOT_NAMES.test(m[1]));
  const said = [
    new RegExp(`(?:[Мм]еня\\s+зовут|[Мм]о[её]\\s+имя)\\s+${NAME}`),
    new RegExp(`(?<![а-яёА-ЯЁ])(?:[Ээ]то(?:\\s+снова)?|[Яя])\\s+${NAME}(?![а-яё])`),
    new RegExp(`(?:[Сс]\\s+уважением,?|[Сс]пасибо[,.!]?)\\s+${NAME}(?![а-яё])`),
    new RegExp(`(?:^|[.!?,\\n\\u0001]\\s*)(?:[—–-]\\s*)?${NAME}[.!]?\\s*$`),
  ].map((re) => rest.match(re));
  const name = [said[0], said[1], signed, said[2], said[3]].find((m) => m && !NOT_NAMES.test(m[1]));
  if (name) {
    fields.name = name[1];
    take('name', name.index! + name[0].lastIndexOf(name[1]), name[1].length);
  }

  return { fields, marks: marks.sort((a, b) => a.start - b.start) };
}

export const REQUIRED = ['product', 'budget', 'deadline', 'contact'] as const;
export type Required = (typeof REQUIRED)[number];
export const missing = (f: Fields): Required[] => REQUIRED.filter((k) => f[k] === undefined);

/** Новые сведения дополняют заявку. То, что менеджер поправил руками, они не перезаписывают. */
export function merge(base: Fields, next: Fields, locked: readonly (keyof Fields)[] = []): Fields {
  const out: Fields = { ...base };
  for (const key of Object.keys(next) as (keyof Fields)[]) {
    if (locked.includes(key) || next[key] === undefined) continue;
    if (key === 'qty' && next.product === undefined) continue;
    Object.assign(out, { [key]: next[key] });
  }
  return out;
}
