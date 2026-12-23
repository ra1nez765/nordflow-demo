import { EXTRA_DAYS, MATERIALS, PRODUCTS } from './catalog';
import { days, rub } from './format';

export interface Doc {
  id: string;
  title: string;
  /** Абзацы. Ответом всегда служит один абзац целиком, дословно. */
  body: string[];
}

const pct = (f: number) => Math.round(Math.abs(f - 1) * 100);
const walnut = MATERIALS.find((m) => m.id === 'walnut')!;
const ash = MATERIALS.find((m) => m.id === 'ash')!;

export const DOCS: Doc[] = [
  {
    id: 'price',
    title: 'Цены',
    body: [
      ...PRODUCTS.map((p) => `${p.title} из дуба: цена от ${rub(p.price)}.`),
      `Орех дороже дуба на ${pct(walnut.factor)}\u00a0%, ясень дешевле на ${pct(ash.factor)}\u00a0%.`,
      'Нестандартный размер считаем после замера, цена может измениться в обе стороны.',
    ],
  },
  {
    id: 'terms',
    title: 'Сроки',
    body: [
      ...PRODUCTS.map((p) => `${p.title}: срок изготовления ${days(p.days)} после предоплаты.`),
      `Каждое следующее изделие в одном заказе добавляет к сроку ${days(EXTRA_DAYS)}.`,
      'Если срок сдвигается по нашей вине, предупреждаем заранее и доставляем бесплатно.',
    ],
  },
  {
    id: 'delivery',
    title: 'Доставка и сборка',
    body: [
      'Доставка по Москве стоит 2\u00a0500 ₽, по области добавляем 40\u00a0₽ за километр от МКАД.',
      'В другие города отправляем транспортной компанией, доставку оплачивает покупатель по её тарифу.',
      'Подъём на этаж без лифта стоит 500\u00a0₽ за этаж, на лифте поднимаем бесплатно.',
      'Сборка входит в цену, если мебель везёт наша бригада.',
    ],
  },
  {
    id: 'payment',
    title: 'Оплата',
    body: [
      'Предоплата 50\u00a0%, остаток после приёмки готовой мебели.',
      'Оплатить можно картой, переводом по счёту или через СБП, юрлицам выставляем счёт.',
      'Если отменить заказ до начала раскроя, вернём предоплату полностью.',
      'Рассрочка возможна на три месяца для заказов от 100\u00a0000 ₽.',
    ],
  },
  {
    id: 'care',
    title: 'Материалы и уход',
    body: [
      'Работаем с массивом дуба, ореха и ясеня, плиту и ламинат не используем.',
      'Мебель покрываем маслом с воском. Обновлять масло на столешнице нужно раз в год.',
      'Протирайте мебель мягкой влажной тканью, средства с хлором и абразивом портят покрытие.',
      'Горячую посуду ставьте на подставку: на масле остаётся белый след.',
    ],
  },
  {
    id: 'warranty',
    title: 'Гарантия',
    body: [
      'Гарантия на мебель 2 года со дня доставки.',
      'Если появилась трещина или разошёлся шов, починим бесплатно в течение гарантии.',
      'Царапины и следы от воды гарантия не покрывает, но мы можем отшлифовать поверхность за отдельную плату.',
    ],
  },
];

const STOP = new Set('и в во на по за из с со к о об от до у а но или ли же бы вы мы я он она они это как что какой какая какие какое каков мне нам вам вас нас ваш ваша ваши есть быть будет если то можно нужно хочу для при без не нет да так очень уже ещё еще сколько когда где кто чем про подскажите скажите пожалуйста здравствуйте добрый день один одна одно нужна нужны нужен делаете делают есть'.split(' '));

/** Лёгкая основа слова: срезает частые русские окончания. */
export function stem(word: string) {
  const w = word.toLowerCase().replace(/ё/g, 'е');
  if (w.length < 4) return w;
  const cut = w.replace(/(?:иями|ями|ами|ого|его|ому|ему|ыми|ими|ться|тся|ешь|ете|ите|ает|ают|яют|ует|уют|ить|ать|ять|еть|ут|ют|ат|ят|ит|ет|ов|ев|ей|ой|ый|ий|ая|яя|ое|ее|ые|ие|ую|юю|ом|ем|ам|ям|ах|ях|ых|их|ия|ию|ии|ья|ью|ьи|а|я|о|е|ы|и|у|ю|ь)$/, '');
  return cut.length >= 3 ? cut : w.slice(0, 3);
}

/** Разговорные слова, которыми спрашивают о том, что в документах названо иначе. */
const SYNONYMS: [RegExp, string[]][] = [
  [/^(?:стоит|стоить|стоимост|почем|прайс|расценк|обойд)/, ['цена']],
  [/^(?:привез|довез|доставл|достав)/, ['доставка']],
  [/^(?:сделает|сделать|изготов|готов|успе|ждать|долг)/, ['срок', 'изготовления']],
  [/^(?:сломал|сломает|трещин|трес)/, ['трещина', 'гарантия']],
  [/^(?:ухажив|чист|мыть|протир)/, ['протирайте', 'тканью']],
  [/^(?:аванс|задаток|предоплат)/, ['предоплата', 'остаток', 'приёмки']],
  [/^(?:верн|возврат|отмен|отказа|передума)/, ['отменить', 'вернём']],
  [/^(?:кредит|частями)/, ['рассрочка']],
  [/^(?:лестниц|поднят|подним|поднес)/, ['подъём', 'этаж']],
  [/^(?:собер|собрат|собира|монтаж)/, ['сборка']],
  [/^(?:сделан|материал)/, ['массивом', 'работаем']],
  [/^(?:обнов|покрыт|покрас)/, ['масло', 'обновлять', 'столешнице']],
  [/^(?:лдсп|дсп|мдф|плит)/, ['плиту', 'ламинат']],
  [/^(?:дерев|пород|древесин)/, ['массивом']],
  [/^(?:юрлиц|организац|компани|безнал)/, ['юрлицам', 'счёт']],
  [/^(?:город|регион|питер|казан|росси)/, ['города', 'транспортной']],
];

const words = (text: string) => text.toLowerCase().replace(/ё/g, 'е').match(/[а-яa-z]+|\d+/g) ?? [];
const terms = (text: string) => words(text).filter((w) => !STOP.has(w)).map(stem);

interface Entry { doc: number; para: number; bag: Map<string, number>; size: number }
const INDEX: Entry[] = DOCS.flatMap((d, doc) =>
  d.body.map((p, para) => {
    const list = terms(p);
    const bag = new Map<string, number>();
    for (const t of list) bag.set(t, (bag.get(t) ?? 0) + 1);
    return { doc, para, bag, size: list.length };
  }),
);
const AVG = INDEX.reduce((s, e) => s + e.size, 0) / INDEX.length;
const DF = new Map<string, number>();
for (const e of INDEX) for (const t of e.bag.keys()) DF.set(t, (DF.get(t) ?? 0) + 1);
const idf = (t: string) => Math.log(1 + (INDEX.length - (DF.get(t) ?? 0) + 0.5) / ((DF.get(t) ?? 0) + 0.5));

export interface Answer { doc: Doc; para: number; text: string; score: number }

/**
 * Поиск BM25 по абзацам. Возвращает null, если надёжного совпадения нет:
 * лучше честно передать вопрос человеку, чем ответить похожим абзацем.
 */
export function ask(question: string): Answer | null {
  const raw = words(question).filter((w) => !STOP.has(w));
  if (!raw.length) return null;
  const query = new Map<string, number>();
  let known = 0;
  let total = 0;
  for (const w of raw) {
    const extra = SYNONYMS.filter(([re]) => re.test(w)).flatMap(([, list]) => list.map(stem));
    const own = stem(w);
    // Незнакомое слово весит больше частого: «скидки на мебель» спрашивают про скидки, а не про мебель
    const weight = DF.has(own) ? idf(own) : extra.length ? Math.max(...extra.map(idf)) : idf('');
    total += weight;
    if (DF.has(own) || extra.length) known += weight;
    query.set(own, 1);
    for (const t of extra) query.set(t, Math.max(query.get(t) ?? 0, 0.9));
  }
  let best: { e: Entry; score: number } | null = null;
  for (const e of INDEX) {
    let score = 0;
    for (const [t, weight] of query) {
      const f = e.bag.get(t);
      if (f) score += (weight * idf(t) * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * e.size) / AVG));
    }
    if (!best || score > best.score) best = { e, score };
  }
  // Большая часть смысла вопроса должна быть знакома документам, иначе вопрос не про мастерскую
  if (!best || best.score < 1.6 || known / total < 0.5) return null;
  const doc = DOCS[best.e.doc];
  return { doc, para: best.e.para, text: doc.body[best.e.para], score: best.score };
}
