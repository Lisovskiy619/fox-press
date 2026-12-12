(() => {
    'use strict';
    const zone = 'Europe/Moscow';
    const dayMs = 86400000;
    const time = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
    const date = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, day: 'numeric', month: 'long', weekday: 'short' });
    const short = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, day: 'numeric', month: 'numeric' });
    const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });

    const node = (tag, text, cls) => {
        const el = document.createElement(tag);
        if (text !== undefined) el.textContent = text;
        if (cls) el.className = cls;
        return el;
    };
    const midnight = day => Date.parse(day + 'T00:00:00+03:00');
    const label = (day, format = date) => format.format(midnight(day));
    const stamp = value => Date.parse(value.length === 10 ? value + 'T00:00:00+03:00' : value);
    const duration = minutes => {
        const hours = Math.floor(minutes / 60);
        const rest = minutes % 60;
        return [hours ? hours + ' ч' : '', rest || !hours ? rest + ' мин' : ''].filter(Boolean).join(' ');
    };
    const range = ([a, b]) => time.format(a) + '–' + time.format(b);
    const moment = e => e.allDay ? 'Весь день' :
        time.format(stamp(e.start)) + (e.end ? '–' + time.format(stamp(e.end)) : ' · окончание не указано');
    const source = (title, href) => {
        const a = node('a', title);
        a.href = href;
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        return a;
    };

    function section(parent, name) {
        const part = node('section', undefined, 'personal-section');
        part.append(node('h3', name));
        parent.append(part);
        return part;
    }
    function list(parent, values, empty, render = value => node('li', value)) {
        if (!values.length) {
            parent.append(node('p', empty, 'personal-muted'));
            return;
        }
        const ul = node('ul', undefined, 'personal-list');
        ul.append(...values.map(render));
        parent.append(ul);
    }
    function eventRow(e, showDay = false) {
        const row = node('li');
        const prefix = showDay ? date.format(stamp(e.start)) + ' · ' : '';
        row.append(node('strong', prefix + moment(e) + ' · '), document.createTextNode(e.title),
            node('small', e.calendar + (e.declined ? ' · участие отклонено' : e.transparent ? ' · без блока занятости' : '')));
        return row;
    }
    function exactChanges(current, previous) {
        if (previous?.editorial?.version !== 1) return null;
        const old = previous.editorial;
        // An event entering or leaving a rolling horizon at midnight isn't a calendar edit.
        const lower = Math.max(midnight(current.day), midnight(old.day));
        const upper = Math.min(midnight(current.day), midnight(old.day)) + 30 * dayMs;
        const inside = e => {
            const start = stamp(e.start);
            const end = e.end ? stamp(e.end) : e.allDay ? start + dayMs : start;
            return start < upper && (start >= lower || end > lower);
        };
        const before = new Map(old.schedule.map(e => [e.id, e]));
        const after = new Map(current.schedule.map(e => [e.id, e]));
        const changes = [];
        for (const e of current.schedule) {
            const p = before.get(e.id);
            if (!p && inside(e)) changes.push({ kind: 'Добавлено', event: e });
            else if (p && (inside(p) || inside(e)) && ['start', 'end', 'title', 'calendar', 'allDay', 'declined', 'transparent'].some(k => p[k] !== e[k])) {
                changes.push({ kind: 'Изменено', event: e, before: p });
            }
        }
        for (const e of old.schedule) {
            if (!after.has(e.id) && inside(e)) changes.push({ kind: 'Больше нет в выпуске', event: e });
        }
        return changes;
    }
    function renderChanges(parent, edition, previous) {
        const changes = exactChanges(edition, previous);
        const byId = new Map(edition.schedule.map(e => [e.id, e]));
        const rows = changes ?? (edition.providerChanges || []).flatMap(c => byId.has(c.id) ? [{ kind: c.kind, event: byId.get(c.id) }] : []);
        if (changes !== null) {
            parent.append(node('p', 'Сравнение с выпуском от ' + date.format(Date.parse(previous.generated)) + ', ' +
                time.format(Date.parse(previous.generated)) + '. Учтён общий период двух выпусков.', 'personal-muted'));
        } else {
            parent.append(node('p', 'Для точного сравнения нужен предыдущий аналитический выпуск. Ниже — изменения, которые отметил Google Calendar.', 'personal-muted'));
        }
        list(parent, rows, changes === null ? 'Google Calendar не сообщил об обновлениях доступных записей.' : 'В общем периоде двух выпусков изменений нет.', item => {
            const row = eventRow(item.event, true);
            row.prepend(node('strong', item.kind + ' · '));
            if (item.before && (item.before.start !== item.event.start || item.before.end !== item.event.end)) {
                row.append(node('small', 'Раньше: ' + date.format(stamp(item.before.start)) + ' · ' + moment(item.before)));
            }
            return row;
        });
    }
    function occupancy(parent, edition) {
        const rail = node('div', undefined, 'personal-rail');
        rail.setAttribute('role', 'img');
        rail.setAttribute('aria-label', edition.occupancy.length ? 'Занятые интервалы за день: ' + edition.occupancy.map(range).join(', ') : 'Занятых интервалов нет');
        const start = midnight(edition.day);
        for (const [a, b] of edition.occupancy) {
            const mark = node('span');
            mark.style.left = (a - start) / dayMs * 100 + '%';
            mark.style.width = (b - a) / dayMs * 100 + '%';
            mark.title = range([a, b]);
            rail.append(mark);
        }
        const labels = node('div', undefined, 'personal-rail-labels');
        labels.append(...['00', '06', '12', '18', '24'].map(hour => node('span', hour + ':00')));
        parent.append(rail, labels);
    }
    function chart(parent, rows, description) {
        const fig = node('figure', undefined, 'personal-chart');
        const bars = node('div', undefined, 'personal-bars');
        const max = Math.max(60, ...rows.map(row => row.minutes));
        for (const row of rows) {
            const item = node('div', undefined, 'personal-bar-row');
            const metric = node('div', undefined, 'personal-bar-value');
            metric.append(node('span', duration(row.minutes)));
            const track = node('div', undefined, 'personal-track');
            const fill = node('span');
            fill.style.width = row.minutes / max * 100 + '%';
            track.append(fill);
            item.append(node('span', label(row.day, short)), track, metric);
            bars.append(item);
        }
        fig.append(bars, node('figcaption', description, 'personal-muted'));
        parent.append(fig);
    }
    function renderSchedule(parent, edition) {
        const details = node('details', undefined, 'personal-schedule');
        details.append(node('summary', 'Полное расписание на 30 дней · ' + edition.schedule.length + ' записей'));
        if (!edition.schedule.length) details.append(node('p', 'На этот период записей в календарях нет.'));
        const groups = new Map();
        for (const event of edition.schedule) {
            const d = dayKey.format(stamp(event.start));
            if (!groups.has(d)) groups.set(d, []);
            groups.get(d).push(event);
        }
        for (const [day, events] of groups) {
            const part = node('section', undefined, 'personal-schedule-day');
            part.append(node('h4', label(day)));
            list(part, events, '', e => eventRow(e));
            details.append(part);
        }
        parent.append(details);
    }
    function renderAlmanac(parent, edition) {
        const h = section(parent, 'Необычные даты');
        list(h, edition.observances, 'В ближайшие семь дней в редакционном справочнике нет проверенных памятных дат.', item => {
            const row = node('li');
            row.append(node('strong', label(item.date) + ' · ' + item.title), node('p', item.note), source('Источник даты', item.url));
            return row;
        });
        const t = section(parent, 'Цолькин');
        t.append(node('p', edition.tzolkin.day, 'personal-maya-day'),
            node('p', 'Традиционный образ знака: ' + edition.tzolkin.symbol + '.'),
            node('p', 'Простыми словами: ' + edition.tzolkin.plain),
            node('p', 'Культурная символика и редакционная подсказка для размышления. Это не прогноз.', 'personal-muted'),
            source('О календаре майя · Smithsonian', 'https://maya.nmai.si.edu/calendar/calendar-system'));
    }
    window.renderPersonalEdition = (target, packet, previous) => {
        if (packet.editorial?.version !== 1) {
            const details = node('details', undefined, 'personal-schedule');
            details.append(node('summary', 'Расписание сохранённого выпуска'));
            list(details, packet.events, 'Событий нет.', e => node('li', e.start + ' · ' + e.title + ' · ' + e.calendar));
            target.replaceChildren(node('p', 'Аналитический выпуск ещё не опубликован.'), details);
            return;
        }
        const e = packet.editorial;
        const page = node('article', undefined, 'personal-print');
        const head = node('header', undefined, 'personal-masthead');
        head.append(node('p', 'FOX PRESS / ЛИЧНЫЙ ВЫПУСК', 'personal-kicker'), node('h2', e.title),
            node('p', 'Редакция ' + date.format(Date.parse(e.generated)) + ' · ' + time.format(Date.parse(e.generated)) + ' МСК', 'personal-edition-date'));
        page.append(head);
        const columns = node('div', undefined, 'personal-columns');
        const lead = node('div', undefined, 'personal-lead');
        const sidebar = node('div', undefined, 'personal-sidebar');
        columns.append(lead, sidebar);
        page.append(columns);
        const read = section(lead, 'Главная статья');
        e.article.forEach(paragraph => read.append(node('p', paragraph)));
        const load = section(lead, 'Нагрузка и сравнение');
        const metrics = node('dl', undefined, 'personal-metrics');
        const today = e.daily.find(row => row.day === e.day);
        for (const [name, value] of [
            ['Сегодня', duration(today.minutes)], ['Следующие 7 дней', duration(e.week.minutes)],
            ['Следующие 30 дней', duration(e.month.minutes)],
            ['Предыдущие 7 дней', e.past.entries ? duration(e.past.minutes) : 'Нет записей']
        ]) {
            const group = node('div');
            group.append(node('dt', name), node('dd', value));
            metrics.append(group);
        }
        load.append(metrics);
        if (e.past.entries) {
            const delta = e.week.minutes - e.past.minutes;
            load.append(node('p', delta ? 'В ближайшие 7 дней занятость по календарю ' + (delta > 0 ? 'выше' : 'ниже') +
                ' на ' + duration(Math.abs(delta)) + '.': 'Суммарная занятость за два семидневных периода одинакова.'));
        }
        load.append(node('p', 'Ближайшие периоды включают сегодня. Нагрузка — длительность занятых интервалов по календарю, без двойного подсчёта пересечений. События на весь день и без указанного окончания не входят в часы.', 'personal-muted'));
        chart(load, e.daily.slice(7, 14), 'Занятость по дням · ближайшие 7 дней');
        const more = node('details', undefined, 'personal-schedule');
        more.append(node('summary', 'Динамика на 30 дней' + (e.past.entries ? ' и предыдущие 7 дней' : '')));
        chart(more, e.daily.slice(7), 'Занятые интервалы · ближайшие 30 дней');
        if (e.past.entries) chart(more, e.daily.slice(0, 7), 'Занятые интервалы · предыдущие 7 дней');
        load.append(more);
        const day = section(sidebar, 'Шкала занятости');
        occupancy(day, e);
        day.append(node('p', 'Свободные окна от 30 минут. Учитывается остаток дня с 09:00 до 21:00 МСК.', 'personal-muted'));
        list(day, e.openings.map(w => range(w) + ' · ' + duration(Math.round((w[1] - w[0]) / 60000))), 'Подходящих окон в этом интервале нет.');
        const clash = section(sidebar, 'Пересечения');
        if (e.conflicts.count > e.conflicts.pairs.length) clash.append(node('p', 'Показаны первые ' + e.conflicts.pairs.length + ' из ' + e.conflicts.count + ' пересечений.'));
        list(clash, e.conflicts.pairs.map(item => date.format(item.from) + ' · ' + range([item.from, item.to]) + ' · ' + item.titles.join(' / ')),
            'В ближайшие 30 дней занятые встречи не пересекаются.');
        const byId = new Map(e.schedule.map(event => [event.id, event]));
        const attention = section(sidebar, 'Важное впереди');
        attention.append(node('p', 'Редакционный отбор по названиям: дедлайны, платежи, экзамены и другие явные маркеры.', 'personal-muted'));
        list(attention, e.important.slice(0, 8).map(id => byId.get(id)).filter(Boolean), 'Явных маркеров важности в названиях не найдено.', event => eventRow(event, true));
        const changes = section(lead, 'Что изменилось');
        renderChanges(changes, e, previous);
        list(section(lead, 'Рекомендации редакции'), e.advice, 'Рекомендаций для этого выпуска нет.');
        renderAlmanac(sidebar, e);
        renderSchedule(page, e);
        target.replaceChildren(page);
    };
})();
