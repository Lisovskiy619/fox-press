const DAY = 86400000;
const MINUTE = 60000;
const MOSCOW = 'Europe/Moscow';
const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: MOSCOW });
const weekday = new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW, weekday: 'long', day: 'numeric', month: 'long' });
const clock = new Intl.DateTimeFormat('ru-RU', { timeZone: MOSCOW, hour: '2-digit', minute: '2-digit' });
const holidays = {
    '01-04': ['Всемирный день азбуки Брайля', 'Дата ООН, посвящённая доступности письменной коммуникации.'],
    '02-21': ['Международный день родного языка', 'Дата ЮНЕСКО о языковом и культурном разнообразии.'],
    '03-30': ['Международный день за мир без отходов', 'Дата ООН о сокращении отходов и устойчивом потреблении.'],
    '04-20': ['День китайского языка в ООН', 'Один из дней, посвящённых официальным языкам ООН.'],
    '05-20': ['Всемирный день пчёл', 'Дата ООН о роли пчёл и других опылителей.'],
    '06-21': ['Международный день йоги', 'Дата ООН, посвящённая практике йоги.'],
    '07-20': ['Всемирный день шахмат', 'Дата ООН совпадает с годовщиной основания Международной шахматной федерации.'],
    '08-19': ['Всемирный день гуманитарной помощи', 'Дата ООН, посвящённая гуманитарным работникам.'],
    '09-07': ['Международный день чистого воздуха для голубого неба', 'Дата ООН о качестве воздуха.'],
    '09-30': ['Международный день перевода', 'Дата ООН о роли переводчиков в международном общении.'],
    '10-09': ['Всемирный день почты', 'Дата Всемирного почтового союза.'],
    '10-31': ['Всемирный день городов', 'Дата ООН о развитии городов.'],
    '11-05': ['Всемирный день распространения информации о проблеме цунами', 'Дата ООН о готовности и раннем предупреждении.'],
    '11-19': ['Всемирный день туалета', 'Дата ООН о доступе к безопасным санитарным условиям.'],
    '12-05': ['Всемирный день почв', 'Дата ООН о сохранении плодородных почв.'],
    '12-11': ['Международный день гор', 'Дата ООН о горных экосистемах и сообществах.'],
    '12-13': ['День святой Люсии', 'В Швеции его отмечают шествиями со свечами и традиционными песнями.', 'https://visitsweden.com/what-to-do/culture-history-and-art/swedish-traditions/christmas/lucia/'],
    '12-18': ['День арабского языка в ООН', 'Дата о роли арабского языка и его культурном наследии.'],
    '12-20': ['Международный день солидарности людей', 'Дата ООН о сотрудничестве и взаимной поддержке.']
};
const signs = [
    ['Имиш', 'крокодил', 'Подумайте, что нужно подготовить, чтобы новое дело могло начаться.'],
    ['Ик', 'ветер', 'Выберите разговор, который стоит провести спокойно и прямо.'],
    ['Акбаль', 'ночь', 'Оставьте немного тишины, чтобы обдумать трудный вопрос.'],
    ['Кан', 'семя', 'Назовите один маленький шаг, из которого может вырасти большое дело.'],
    ['Чикчан', 'змея', 'Прислушайтесь к телу и назовите то, что отнимает силы.'],
    ['Кими', 'смерть и переход', 'Подумайте, что уже можно завершить и отпустить.'],
    ['Маник', 'олень', 'Сделайте паузу и оглядитесь, прежде чем выбрать направление.'],
    ['Ламат', 'звезда', 'Выберите ориентир, на который можно опереться сегодня.'],
    ['Мулук', 'вода', 'Назовите то, что вы готовы отдать или чем готовы поделиться.'],
    ['Ок', 'собака', 'Вспомните, кому вы доверяете и кому можете помочь.'],
    ['Чуэн', 'обезьяна', 'Попробуйте подойти к привычному делу с любопытством и игрой.'],
    ['Эб', 'дорога', 'Проверьте, ведёт ли ближайший шаг туда, куда вы хотите прийти.'],
    ['Бен', 'тростник', 'Подумайте, где сейчас стоит дать себе больше опоры.'],
    ['Иш', 'ягуар', 'Обратите внимание на то, что становится заметно в тишине.'],
    ['Мен', 'орёл', 'Отойдите от деталей и посмотрите на ситуацию целиком.'],
    ['Киб', 'сова и память', 'Спросите себя, чему уже научил похожий опыт.'],
    ['Кабан', 'земля и движение', 'Заметьте, что сдвинулось с места и какой следующий шаг возможен.'],
    ['Эцнаб', 'кремень', 'Отделите то, что вы знаете, от того, что пока предполагаете.'],
    ['Кавак', 'гроза', 'Дайте себе время переждать напряжение и расставить приоритеты.'],
    ['Ахав', 'солнце и образ правителя', 'Назовите одно решение, за которое готовы взять ответственность.']
];

function editionDay(value) {
    return dateFormat.format(value);
}

function tzolkin(day) {
    const n = Math.floor(Date.parse(day + 'T00:00:00Z') / DAY) + 2440588 - 584283;
    const mod = (x, y) => ((x % y) + y) % y;
    const [sign, symbol, plain] = signs[mod(n + 19, 20)];
    return { day: (mod(n + 3, 13) + 1) + ' ' + sign, symbol, plain };
}

function merged(intervals) {
    const result = [];
    for (const [start, end] of intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
        if (start >= end) continue;
        const previous = result.at(-1);
        if (previous && start <= previous[1]) previous[1] = Math.max(end, previous[1]);
        else result.push([start, end]);
    }
    return result;
}

function isBusy(event) {
    return !event.allDay && !event.unknownEnd && !event.transparent && !event.declined && event.to > event.from;
}

function reportDay(entries, start) {
    const end = start + DAY;
    const events = entries.filter(e => e.from < end && (e.to > start || e.from >= start));
    const intervals = merged(events.filter(isBusy).map(e => [Math.max(e.from, start), Math.min(e.to, end)]));
    return {
        day: editionDay(new Date(start)), count: events.length, allDay: events.filter(e => e.allDay).length,
        minutes: Math.round(intervals.reduce((sum, [a, b]) => sum + b - a, 0) / MINUTE),
        intervals
    };
}

function reportPeriod(rows) {
    const minutes = rows.reduce((sum, row) => sum + row.minutes, 0);
    return {
        minutes, average: Math.round(minutes / rows.length), entries: rows.reduce((sum, row) => sum + row.count, 0), active: rows.filter(row => row.minutes > 0).length,
        busiest: rows.reduce((best, row) => row.minutes > best.minutes ? row : best, rows[0]).day
    };
}

function freeWindows(intervals, start, end) {
    if (start >= end) return [];
    const result = [];
    let cursor = start;
    for (const [a, b] of intervals) {
        if (b <= start || a >= end) continue;
        if (a > cursor) result.push([cursor, a]);
        cursor = Math.max(cursor, b);
    }
    if (cursor < end) result.push([cursor, end]);
    return result.filter(([a, b]) => b - a >= 30 * MINUTE);
}

function overlaps(entries, start, end) {
    const occupied = entries.filter(e => isBusy(e) && e.from < end && e.to > start);
    const busy = [...new Map(occupied.map(e => [
        e.uid ? JSON.stringify([e.uid, e.from, e.to]) : e.id, e
    ])).values()];
    const pairs = [];
    let count = 0;
    for (let i = 0; i < busy.length; i++) {
        const a = busy[i];
        for (let j = i + 1; j < busy.length && busy[j].from < a.to; j++) {
            const b = busy[j];
            const from = Math.max(start, a.from, b.from);
            const to = Math.min(end, a.to, b.to);
            if (from >= to || (a.uid && a.uid === b.uid && a.from === b.from)) continue;
            count++;
            if (pairs.length < 24) pairs.push({ from, to, titles: [a.title, b.title] });
        }
    }
    return { count, pairs };
}

function selectImportant(entries, now, end) {
    const words = /(?:^|[^\p{L}\p{N}])(?:дедлайн|deadline|экзамен|аттестаци[яию]|оплат[аыу]|плат[её]ж|вылет|рейс|защит[аыу]|собеседовани[ея]|презентаци[яию]|олимпиад[аыу]|стоматолог|врач|при[её]м у врача)(?=$|[^\p{L}\p{N}])/iu;
    const result = [];
    const seen = new Set();
    for (const event of entries) {
        if (event.declined || event.from >= end || (event.to <= now && event.from < now) || !words.test(event.title)) continue;
        const key = event.uid ? JSON.stringify([event.uid, event.from]) : event.id;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(event.id);
    }
    return result;
}

function duration(minutes) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return [hours ? hours + ' ч' : '', rest || !hours ? rest + ' мин' : ''].filter(Boolean).join(' ');
}

const headlineDefaults = {
    conflict: 'В расписании есть пересечения',
    dense: 'Плотный день',
    empty: 'День без записей в календаре',
    open: 'Сегодня без подтверждённых блоков занятости',
    longWindow: 'В расписании осталось длинное свободное окно',
    ordinary: 'Дела и паузы'
};

function editionHeadline(kind, headlines) {
    const line = headlines?.[kind]?.trim?.();
    return typeof line === 'string' && /^[\p{L}«» ,–—-]{12,90}$/u.test(line) ? line : headlineDefaults[kind];
}

function createEdition({ now, start, records, baseline, headlines }) {
    const day = editionDay(now);
    const last = start + 30 * DAY;
    const daily = Array.from({ length: 37 }, (_, i) => reportDay(records, start + (i - 7) * DAY));
    const today = daily[7];
    const week = reportPeriod(daily.slice(7, 14));
    const month = reportPeriod(daily.slice(7));
    const past = reportPeriod(daily.slice(0, 7));
    const schedule = records.filter(e => e.from < last && (e.from >= start || e.to > start));
    const conflicts = overlaps(records, start, last);
    const todayConflicts = overlaps(records, start, start + DAY).count;
    const openings = freeWindows(today.intervals, Math.max(Math.ceil(now.getTime() / MINUTE) * MINUTE, start + 9 * 60 * MINUTE), start + 21 * 60 * MINUTE);
    const longest = openings.reduce((best, current) => !best || current[1] - current[0] > best[1] - best[0] ? current : best, null);
    const important = selectImportant(schedule, now.getTime(), last);
    const kind = todayConflicts ? 'conflict' : today.minutes >= 360 ? 'dense' : !today.count ? 'empty' :
        !today.minutes ? 'open' : longest && longest[1] - longest[0] >= 120 * MINUTE ? 'longWindow' : 'ordinary';
    const focus = editionHeadline(kind, headlines);
    const peak = daily.find(row => row.day === week.busiest);
    const article = [
        'В сегодняшнем календаре записей — ' + today.count + '. Занятое время по встречам с указанным окончанием — ' + duration(today.minutes) + '.',
        longest ? 'Самый длинный оставшийся промежуток без занятых встреч — с ' + clock.format(longest[0]) + ' до ' + clock.format(longest[1]) + '.' :
            'В оставшейся части периода 09:00–21:00 свободных окон от 30 минут нет.',
        week.minutes ? 'В ближайшие семь дней больше всего занятого времени приходится на ' + weekday.format(Date.parse(week.busiest + 'T12:00:00+03:00')) + ' (' + duration(peak.minutes) + ').' :
            'На ближайшие семь дней календарь не показывает встреч, которые блокируют время.',
        'На 30-дневном горизонте событий с признаками повышенного внимания по названию — ' + important.length + '.'
    ];
    const advice = [];
    if (todayConflicts) advice.push('Сверьте пересечения на сегодня и уточните, какую встречу можно перенести.');
    if (longest) advice.push('Если нужен непрерывный отрезок для работы, можно занять часть окна ' + clock.format(longest[0]) + '–' + clock.format(longest[1]) + '.');
    if (!longest) advice.push('Прежде чем добавлять дела на сегодня, проверьте, можно ли перенести их на следующий день.');
    if (important.length) advice.push('Проверьте ближайшее выделенное событие и заранее решите, нужна ли подготовка.');
    const baselineTime = Date.parse(baseline);
    const providerChanges = Number.isFinite(baselineTime) ? schedule.filter(e => Date.parse(e.updated) > baselineTime).map(e => ({
        id: e.id, kind: Date.parse(e.created) > baselineTime ? 'Добавлено' : 'Обновлено'
    })) : null;
    const observances = Array.from({ length: 7 }, (_, i) => editionDay(new Date(start + i * DAY))).flatMap(date => {
        const match = holidays[date.slice(5)];
        return match ? [{ date, title: match[0], note: match[1], url: match[2] || 'https://www.un.org/observances/list-days-weeks' }] : [];
    });
    return {
        version: 1, day, generated: now.toISOString(), title: focus + ' · ' + weekday.format(start),
        article, daily: daily.map(({ intervals, ...row }) => row), week, month, past, openings,
        occupancy: today.intervals, conflicts, important, advice, providerChanges, observances, tzolkin: tzolkin(day),
        schedule: schedule.map(({ id, start: from, end: to, title, calendar, allDay, transparent, declined, unknownEnd }) =>
            ({ id, start: from, end: to, title, calendar, allDay, transparent, declined, unknownEnd }))
    };
}
