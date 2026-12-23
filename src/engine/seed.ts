import { reduce, type Channel, type Deal, type State, type StageId } from './crm';
import { date } from './format';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Рабочее время: задачи на ночь никто не ставит. */
export const workHour = (now: number, shift: number, h: number) => {
  const d = new Date(now);
  d.setDate(d.getDate() + shift);
  d.setHours(h, 0, 0, 0);
  return d.getTime();
};
const inDays = (now: number, n: number) => date(now + n * DAY, now).replace('\u00a0', ' ').replace(/ \d{4}$/, '');

/** Неразрывные пробелы внутри телефона и размера, чтобы строка не рвала их пополам. */
const glue = (t: string) => t.replace(/(?:\+7|8) \d{3} \d{3}|\d{2,4} на \d{2,4}/g, (m) => m.replace(/ /g, '\u00a0'));

/** Клиенты и заказы вымышлены. Даты считаются от сегодняшнего дня, чтобы демо не устаревало. */
export function seed(now: number): State {
  let s: State = { leads: [], deals: [], jobs: [], crmOnline: true, rules: { askMissing: false, dedupe: true, senior: true, seniorFrom: 150000 }, runs: [], nextNum: 111 };
  // Порядок важен: так заказы вставали в очередь к мастерам
  const past: [string, Channel, string, StageId, number, number, ((d: Deal) => Partial<Deal>)?][] = [
    ['p7', 'site', `Скамья в прихожую из ореха, 45 000 ₽, к ${inDays(now, 21)}. Ирина, +7 900 555-01-58`, 'done', 19, 2],
    ['p11', 'site', `Комод из дуба 140 см, 80 тысяч, к ${inDays(now, 16)}. Соня, sonya@example.com`, 'make', 16, 14],
    ['p1', 'site', `Нужна кровать из ореха 160 на 200, бюджет до 130 тысяч, к ${inDays(now, 29)}. Павел, +7 900 555-01-14`, 'make', 11, 6],
    ['p2', 'telegram', `Добрый день! Хотим 6 табуретов из дуба для кафе, 90 тыс, к ${inDays(now, 30)}. Меня зовут Лена, @lena_kofe`, 'make', 8, 3],
    ['p10', 'telegram', `Комод из ореха срочно, через неделю, 100к. @nik_spb`, 'quote', 6, 5, () => ({ lost: 'Не успели к сроку' })],
    ['p8', 'mail', `Обеденный стол из ореха 200 на 100 и доставка, бюджет 95 тысяч, к ${inDays(now, 58)}. anton@example.com. Спасибо, Антон`, 'quote', 5, 0.5, () => ({ task: { text: 'Перезвонить по расчёту', due: workHour(now, -1, 16) } })],
    ['p12', 'mail', `2 стеллажа из ясеня 100 на 200, 90 тысяч, к ${inDays(now, 66)}. Артём, artem@example.com`, 'make', 5, 2],
    ['p3', 'mail', `Рабочий стол 140х70 из дуба, до 60 000 руб, к ${inDays(now, 54)}. gleb@example.com. С уважением, Глеб`, 'quote', 4, 1.6],
    ['p13', 'telegram', `Скамья из ясеня 120 на 40, 30 тысяч, к ${inDays(now, 27)}. Меня зовут Юля, @yulia_doma`, 'make', 4, 1],
    ['p5', 'telegram', `Два кресла в гостиную, 130к, через 9 недель. Это Тимур, @timur_home`, 'measure', 3, 0.6, () => ({ task: { text: 'Согласовать время замера', due: workHour(now, 1, 11) } })],
    ['p4', 'site', `Интересует комод из ясеня, бюджет 70 тысяч, до ${inDays(now, 61)}. Марина, +7 900 555-01-37`, 'measure', 2, 1],
    ['p6', 'telegram', `Стеллаж из дуба 120 на 200, до 55 тысяч, к ${inDays(now, 52)}. Меня зовут Ольга, @olga_books`, 'new', 0.1, 0.1],
    ['p9', 'site', `Два обеденных стола из ореха для переговорной, 240 на 110, 180 тысяч, к ${inDays(now, 57)}. Вера, vera@example.com`, 'new', 0.05, 0.05],
  ];
  for (const [id, channel, text, stage, created, since, patch] of past) {
    s = reduce(s, { type: 'receive', id, channel, text: glue(text), now: now - created * DAY });
    s = reduce(s, { type: 'send', leadId: id, now: now - created * DAY + 9 * 60000, separate: true });
    if (stage !== 'new') s = reduce(s, { type: 'move', dealId: `d-${id}`, stage, now: now - since * DAY });
    s = { ...s, deals: s.deals.map((d) => (d.leadId === id ? { ...d, ...patch?.(d) } : d)) };
  }
  const fresh: [string, Channel, string, number, string?][] = [
    ['n1', 'mail', 'Здравствуйте! Подскажите по кровати 180 на 200. Нужна из дуба. sveta@example.com', 95, `Бюджет до 120 тысяч, хотелось бы к ${inDays(now, 70)}. Светлана`],
    ['n2', 'telegram', `Привет! Это снова Тимур, @timur_home. Давайте три кресла вместо двух, бюджет 195 тысяч, срок тот же, через 9 недель`, 41],
    ['n3', 'telegram', `Добрый день! Нужен обеденный стол из дуба, 180 на 90. Бюджет до 90 тысяч, хотим к ${inDays(now, 60)}. Меня зовут Анна, +7 900 555-01-72`, 6],
  ];
  for (const [id, channel, text, minutes, reply] of fresh) s = reduce(s, { type: 'receive', id, channel, text: glue(text), reply, now: now - minutes * 60000 });
  return { ...s, runs: [...s.runs].sort((a, b) => b.at - a.at) };
}

/** Письма, которые приходят по кнопке «Новое сообщение». */
export const INCOMING = (now: number): { channel: Channel; text: string; reply?: string }[] => ([
  { channel: 'telegram', text: 'Нужны 4 табурета на кухню, ясень. Телефон 8 900 555-01-90, Кирилл', reply: `До 60 тысяч, нужны к ${inDays(now, 47)}` },
  { channel: 'site', text: `Рабочий стол из ореха 160х80, до 75 тыс., к ${inDays(now, 49)}. Дарья, dasha@example.com` },
  { channel: 'mail', text: 'Хочу кресло как на фото, бюджет 65 000 руб. roman@example.com. С уважением, Роман', reply: `Лучше к ${inDays(now, 58)}` },
  { channel: 'telegram', text: `Стеллаж для мастерской, дуб, 100-120 тысяч за всё, нужно 2 стеллажа к ${inDays(now, 34)}. @masha_clay` },
  { channel: 'site', text: `Комод из дуба 120 см, 80к, к ${inDays(now, 53)}. Егор, +7 900 555-01-21` },
] as { channel: Channel; text: string; reply?: string }[]).map((m) => ({ ...m, text: glue(m.text) }));

/** Примеры для первого экрана. */
export const EXAMPLES = (now: number) => [
  `Добрый день! Нужен обеденный стол из дуба, 180 на 90. Бюджет до 90 тысяч, хотим к ${inDays(now, 60)}. Анна, +7 900 555-01-72`,
  `4 табурета из ясеня, до 60к, к ${inDays(now, 47)}. Кирилл, @kirill_bar`,
  `Хочу кресло в кабинет, 65 000 ₽, через 2 месяца. Меня зовут Роман, roman@example.com`,
  `Стеллаж из ореха 120х200, до 55 тыс., к ${inDays(now, 12)}. Ольга, +7 900 555-01-33`,
].map(glue);
