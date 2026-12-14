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
        const h = edition.observances.length ? section(parent, 'Необычные даты') : null;
        if(h) list(h, edition.observances, 'В ближайшие семь дней в редакционном справочнике нет проверенных памятных дат.', item => {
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
        head.append(node('p', 'FOX PRESS / ЛИЧНЫЙ ВЫПУСК', 'personal-kicker'), node('h2', (e.daily.find(v=>v.day===e.day)?.minutes >= 360 ? 'Плотный день' : 'Дела и время для себя') + ' · ' + label(e.day)),
            node('p', 'Редакция ' + date.format(Date.parse(e.generated)) + ' · ' + time.format(Date.parse(e.generated)) + ' МСК', 'personal-edition-date'));
        page.append(head);
        const columns = node('div', undefined, 'personal-columns');
        const lead = node('div', undefined, 'personal-lead');
        const sidebar = node('div', undefined, 'personal-sidebar');
        columns.append(lead, sidebar);
        page.append(columns);
        const todayStart = midnight(e.day), todayEnd = todayStart + dayMs;
        const events = e.schedule.filter(v => !v.declined && stamp(v.start) < todayEnd && (stamp(v.start) >= todayStart || (v.end && stamp(v.end) > todayStart)));
        const unique = [...new Map(events.map(v => [JSON.stringify([v.start,v.end,v.title]),v])).values()].sort((a,b)=>stamp(a.start)-stamp(b.start));
        const schedule = section(lead, 'Расписание дня');
        list(schedule, unique, 'Сегодня записей нет.', v => {
            const row = node('li'); row.append(node('strong', moment(v)+' · '), document.createTextNode(v.title)); return row;
        });
        const plan = section(lead, 'Как распределить день');
        const today = e.daily.find(v=>v.day===e.day);
        const windows = e.openings || [];
        const longest = [...windows].sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
        plan.append(node('p', today.minutes >= 360 ? 'Плотный день: не добавляй необязательные дела между встречами.' : 'Оставь время для личных дел и отдыха.'));
        if(longest) plan.append(node('p', 'Самое длинное окно на момент выпуска: '+range(longest)+'. Используй часть для еды, отдыха или одного личного дела.'));
        else plan.append(node('p','Длинных свободных окон не найдено. Используй короткие паузы для восстановления.'));
        const care = section(lead,'Не забыть о себе');
        list(care, ['Вода — держи рядом и пей регулярно.', 'Питание — сохрани время на полноценный приём пищи.', today.minutes >= 360 ? 'Движение — короткая прогулка или лёгкая разминка, если есть силы.' : 'Движение — выдели время на тренировку или прогулку.', 'Экран — делай короткие перерывы между занятиями.'], '');
        const tomorrow = e.daily.find(v=>midnight(v.day)===todayEnd);
        if(tomorrow) section(lead,'Завтра').append(node('p','Запланированная занятость: '+duration(tomorrow.minutes)+'. Оставь время на сон и подготовку.'));
        const recent = e.daily.filter(v=>midnight(v.day)>=todayStart-2*dayMs && midnight(v.day)<=todayStart);
        const total = recent.reduce((sum,v)=>sum+v.minutes,0);
        const heavy = recent.filter(v=>v.minutes>=360).length;
        if(recent.length===3 && heavy>=2) {
            const recovery=section(lead,'Восстановление');
            recovery.append(node('p','За три дня в календаре занято '+duration(total)+'. Два или больше дней плотные. По возможности оставь вечер без дополнительных обязательств и выдели 7–9 часов на сон.'));
        }
        const life=section(lead,'Время для жизни');
        if(longest && longest[1]-longest[0]>=60*60000) {
            life.append(node('p',range(longest)+' — возможное окно для прогулки, времени с близкими или любимого занятия. Не обязательно заполнять его работой.'));
        } else {
            life.append(node('p','Сегодня лучше выбрать небольшую паузу для себя, не превращая отдых в ещё одну задачу.'));
        }
        const memory = Array.isArray(e.memory) ? e.memory.filter(v=>typeof v==='string').slice(0,5) : [];
        if(memory.length) list(section(lead,'Редакция помнит'),memory,'');
        const load = section(sidebar,'Неделя в цифрах');
        load.append(node('p',duration(e.week.minutes)+' занято по календарю за 7 дней.'));
        chart(load,e.daily.slice(7,14),'Занятость, не только работа');
        const byId = new Map(e.schedule.map(v=>[v.id,v]));
        const attention = section(sidebar,'Важное впереди');
        list(attention,e.important.slice(0,5).map(id=>byId.get(id)).filter(Boolean),'Нет выделенных событий.',v=>{const row=node('li');row.append(node('strong',date.format(stamp(v.start))+' · '+moment(v)+' · '),document.createTextNode(v.title));return row;});
        renderAlmanac(sidebar,e);
        const notes=document.getElementById('private-notes');
        if(notes){notes.hidden=true;if(notes.previousElementSibling)notes.previousElementSibling.hidden=true;if(notes.nextElementSibling)notes.nextElementSibling.hidden=true;}
        target.replaceChildren(page);
    };
})();
