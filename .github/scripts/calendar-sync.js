// Run in the scheduled connector environment with new Function('tools', source)(tools).
// Calendar records stay inside that environment and are passed only to local Node.
const repository = 'Lisovskiy619/fox-press';
const keyPath = 'foxpress-public-key.json';
const feedPath = 'calendar.rsa.json';
const pages = 'https://lisovskiy619.github.io/fox-press/';
const timezone = 'Europe/Moscow';
const keySha = '321606a310c19c3584e81c9a3ebad6a4dc8cbf82';
const keyHash = 'c753207e1119d9a015e69d0ab66a18b373b182da9181eb4525d89eb5a9b34a42';

const encryptor = String.raw`
const { createHash, createPublicKey, randomBytes, publicEncrypt, createCipheriv, constants, webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { deepStrictEqual, rejects } = require('node:assert/strict');

function seal(publicKey, payload) {
    const key = randomBytes(32);
    try {
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', key, iv);
        const bytes = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final(), cipher.getAuthTag()]);
        const wrapped = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
        return { v: 1, wrapped: wrapped.toString('base64'), iv: iv.toString('base64'), data: bytes.toString('base64') };
    } finally {
        key.fill(0);
    }
}

async function selfTest(payload) {
    const pair = await webcrypto.subtle.generateKey({
        name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'
    }, false, ['encrypt', 'decrypt']);
    const jwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
    const envelope = seal(createPublicKey({ key: jwk, format: 'jwk' }), payload);
    const raw = await webcrypto.subtle.decrypt({ name: 'RSA-OAEP' }, pair.privateKey, Buffer.from(envelope.wrapped, 'base64'));
    const key = await webcrypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const params = { name: 'AES-GCM', iv: Buffer.from(envelope.iv, 'base64') };
    const data = Buffer.from(envelope.data, 'base64');
    deepStrictEqual(JSON.parse(new TextDecoder().decode(await webcrypto.subtle.decrypt(params, key, data))), payload);
    data[data.length - 1] ^= 1;
    await rejects(webcrypto.subtle.decrypt(params, key, data));
}

async function main() {
    const { jwkText, expectedHash, payload, mode } = JSON.parse(readFileSync(0, 'utf8'));
    if (createHash('sha256').update(jwkText).digest('hex') !== expectedHash) throw Error();
    const jwk = JSON.parse(jwkText);
    if (jwk.kty !== 'RSA' || jwk.alg !== 'RSA-OAEP-256' || jwk.e !== 'AQAB' || jwk.d) throw Error();
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    if (publicKey.asymmetricKeyDetails.modulusLength !== 3072) throw Error();
    if (mode === 'self-test') await selfTest(payload);
    const envelope = seal(publicKey, payload);
    process.stdout.write(JSON.stringify(envelope) + '\n');
}
main().catch(() => { process.stderr.write('Calendar encryption failed.\n'); process.exitCode = 1; });
`;

function expect(result, message) {
    if (!result || result.isError || !result.structuredContent) throw Error(message);
    return result.structuredContent;
}

function file(path) {
    return tools.mcp__codex_apps__github_fetch_file({ repository_full_name: repository, path, ref: 'main' });
}

function quote(s) {
    return "'" + s.replaceAll("'", "'\\''") + "'";
}

function dayKey(date) {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(date);
}

function dayWindow(now) {
    const start = Date.parse(dayKey(now) + 'T00:00:00+03:00');
    return {
        start,
        time_min: new Date(start - 7 * 86400000).toISOString(),
        time_max: new Date(start + 30 * 86400000).toISOString()
    };
}

async function previousPublishedAt() {
    // The timestamp is commit metadata. Calendar contents stay inside the encrypted feed.
    const url = 'https://api.github.com/repos/' + repository + '/commits?sha=main&path=' + feedPath + '&per_page=1';
    const dateReader = 'const list = JSON.parse(require("node:fs").readFileSync(0)); console.log(list[0]?.commit?.committer?.date ?? "")';
    const result = await tools.exec_command({
        cmd: 'set -o pipefail; curl -fsS --max-time 8 ' + quote(url) + ' | node -e ' + quote(dateReader),
        max_output_tokens: 300
    });
    const date = result.output.trim();
    return result.exit_code === 0 && Number.isFinite(Date.parse(date)) ? date : null;
}

function previousSnapshot(content) {
    const { v, wrapped, iv, data } = JSON.parse(content);
    if (!isEnvelope({ v, wrapped, iv, data })) throw Error('Previous encrypted envelope is invalid.');
    return { v, wrapped, iv, data };
}

async function paginate(read, field, message) {
    const results = [];
    const tokens = new Set();
    let token;
    do {
        const page = expect(await read(token), message);
        if (!Array.isArray(page[field])) throw Error(message);
        results.push(...page[field]);
        token = page.next_page_token;
        if (token && tokens.has(token)) throw Error(message);
        tokens.add(token);
    } while (token);
    return results;
}

function startTime(start) {
    if (typeof start !== 'string') throw Error('Calendar event has no start time.');
    const value = Date.parse(start.length === 10 ? start + 'T00:00:00+03:00' : start);
    if (!Number.isFinite(value)) throw Error('Calendar event has an invalid start time.');
    return value;
}

async function collect({ time_min, time_max }) {
    const calendars = await paginate(token => tools.mcp__codex_apps__google_calendar_list_calendars({
        max_results: 250, next_page_token: token
    }), 'calendars', 'Could not list Google calendars.');
    if (!calendars.length) throw Error('Google Calendar returned no calendars.');
    const readable = [...new Map(calendars.map(c => [c.id, c])).values()].filter(c => c.access_role !== 'freeBusyReader');
    if (!readable.length) throw Error('Google Calendar returned no readable calendars.');
    const groups = await Promise.all(readable.map(async cal => {
        if (typeof cal.id !== 'string' || !cal.id) throw Error('Google Calendar returned an invalid calendar.');
        const rows = await paginate(token => tools.mcp__codex_apps__google_calendar_search_events({
            calendar_id: cal.id, time_min, time_max, timezone_str: timezone, max_results: 250, next_page_token: token
        }), 'events', 'Could not read every Google calendar.');
        const unique = new Map();
        for (const row of rows) {
            if (row.status === 'cancelled') continue;
            const start = row.start_date || row.start;
            const from = startTime(start);
            const allDay = start.length === 10;
            const end = row.end_date || row.end || null;
            const parsedEnd = end ? startTime(end) : from;
            const unknownEnd = !allDay && (row.end_time_unspecified === true || !end || parsedEnd <= from);
            const to = allDay ? Math.max(from + 86400000, parsedEnd) : Math.max(from, parsedEnd);
            if (typeof row.id !== 'string' || !row.id) throw Error('Google Calendar returned an invalid event.');
            const id = JSON.stringify([cal.id, row.id]);
            unique.set(id, {
                id, start, end: unknownEnd ? null : end, from, to, allDay, unknownEnd,
                transparent: row.transparency === 'transparent', declined: row.my_response_status === 'declined',
                title: row.summary || row.display_title || 'Без названия',
                calendar: cal.summary_override || cal.summary || 'Календарь',
                uid: row.i_cal_uid || null, created: row.created || null, updated: row.updated || null
            });
        }
        return [...unique.values()];
    }));
    const events = groups.flat().sort((a, b) => a.from - b.from ||
        a.calendar.localeCompare(b.calendar, 'ru') || a.title.localeCompare(b.title, 'ru'));
    return { events, calendars: readable.length, freeBusyOnly: calendars.length - readable.length };
}

function isEnvelope(envelope) {
    const base64 = value => typeof value === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
    return Object.keys(envelope).sort().join() === 'data,iv,v,wrapped' && envelope.v === 1 &&
        base64(envelope.wrapped) && envelope.wrapped.length === 512 &&
        base64(envelope.iv) && envelope.iv.length === 16 && base64(envelope.data) && envelope.data.length >= 24;
}

async function encrypt(jwkText, mode, payload) {
    const input = JSON.stringify({ jwkText, expectedHash: keyHash, payload, mode });
    const result = await tools.exec_command({
        cmd: 'node -e ' + quote(encryptor) + " <<'FOX_PRESS_ENVELOPE_INPUT'\n" + input + '\nFOX_PRESS_ENVELOPE_INPUT',
        max_output_tokens: Math.ceil(input.length * 2) + 2048
    });
    if (result.exit_code !== 0) throw Error('Local encryption failed.');
    const content = result.output.trim() + '\n';
    const envelope = JSON.parse(content);
    if (!isEnvelope(envelope)) throw Error('Invalid encrypted envelope.');
    return content;
}

async function deployed(commit) {
    // Match Pages to the immutable commit without logging either encrypted response.
    const raw = 'https://raw.githubusercontent.com/' + repository + '/' + commit + '/' + feedPath;
    const url = pages + feedPath + '?commit=' + encodeURIComponent(commit);
    const hashCommand = url => 'set -o pipefail\ncurl -fsS --max-time 8 ' + quote(url) + ' | sha256sum';
    const wanted = await tools.exec_command({ cmd: hashCommand(raw) });
    if (wanted.exit_code !== 0) return false;
    const hash = wanted.output.trim().split(/\s+/)[0];
    if (!/^[a-f0-9]{64}$/.test(hash)) return false;
    for (let attempt = 0; attempt < 18; attempt++) {
        const live = await tools.exec_command({ cmd: (attempt ? 'sleep 5\n' : '') + hashCommand(url) });
        if (live.exit_code === 0 && live.output.trim().split(/\s+/)[0] === hash) return true;
    }
    return false;
}

return async function syncCalendar({ mode, headlines }) {
    if (!['test', 'sync'].includes(mode)) throw Error('Invalid calendar sync mode.');
    const now = new Date();
    const window = dayWindow(now);
    const [keyResult, existingResult] = await Promise.all([file(keyPath), file(feedPath)]);
    const jwk = expect(keyResult, 'Could not fetch the registered public key.');
    const existing = expect(existingResult, 'Could not fetch the existing encrypted feed.');
    if (jwk.sha !== keySha || typeof jwk.content !== 'string') throw Error('Public key has changed.');
    const sampleEvent = {
        id: 'example', start: new Date(window.start + 9 * 3600000).toISOString(),
        end: new Date(window.start + 10 * 3600000).toISOString(), from: window.start + 9 * 3600000,
        to: window.start + 10 * 3600000, title: 'Тестовое событие', calendar: 'Тестовый календарь',
        allDay: false, transparent: false, declined: false, unknownEnd: false
    };
    const prepare = (records, baseline) => ({
        generated: now.toISOString(),
        // Keep the original day-only reader working while the new edition loads.
        events: records.filter(e => e.from < window.start + 86400000 && (e.from >= window.start || e.to > window.start))
            .map(({ start, title, calendar }) => ({ start, title, calendar })),
        editorial: createEdition({ now, start: window.start, records, baseline, headlines })
    });
    // Validate the executor and the key before reading any personal records.
    const fixture = await encrypt(jwk.content, mode === 'test' ? 'self-test' : 'seal', prepare([sampleEvent], null));
    const baseline = mode === 'sync' ? await previousPublishedAt() : null;
    const stats = mode === 'sync' ? await collect(window) : { events: [sampleEvent], calendars: 1, freeBusyOnly: 0 };
    const envelope = mode === 'sync' ? await encrypt(jwk.content, 'seal', prepare(stats.events, baseline)) : fixture;
    // Keep only the immediately prior cipher envelope. It is opened on the device.
    const previous = previousSnapshot(existing.content);
    const content = JSON.stringify({ ...JSON.parse(envelope), previous }) + '\n';
    if (dayKey(new Date()) !== dayKey(now)) throw Error('Moscow date changed. Retry with the new date.');
    const keyAgain = expect(await file(keyPath), 'Could not recheck the public key.');
    if (keyAgain.sha !== keySha) throw Error('Public key changed during sync.');
    const receipt = expect(await tools.mcp__codex_apps__github_update_file({
        repository_full_name: repository, branch: 'main', path: feedPath, sha: existing.sha, content,
        message: mode === 'test' ? 'Test encrypted calendar delivery' : 'Refresh encrypted calendar'
    }), 'Could not commit the encrypted feed.');
    const commit = receipt.commit_sha;
    if (!/^[a-f0-9]{40}$/.test(commit)) throw Error('GitHub did not return a commit SHA.');
    return { commit, pages: await deployed(commit), calendars: stats.calendars, events: stats.events.length, freeBusyOnly: stats.freeBusyOnly };
};
