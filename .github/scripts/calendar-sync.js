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
    const timeMin = dayKey(now) + 'T00:00:00+03:00';
    const tomorrow = new Date(Date.parse(timeMin) + 86400000);
    return { time_min: timeMin, time_max: dayKey(tomorrow) + 'T00:00:00+03:00' };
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

async function collect(window) {
    const calendars = await paginate(token => tools.mcp__codex_apps__google_calendar_list_calendars({
        max_results: 250, next_page_token: token
    }), 'calendars', 'Could not list Google calendars.');
    if (!calendars.length) throw Error('Google Calendar returned no calendars.');
    const readable = [...new Map(calendars.map(c => [c.id, c])).values()].filter(c => c.access_role !== 'freeBusyReader');
    if (!readable.length) throw Error('Google Calendar returned no readable calendars.');
    const groups = await Promise.all(readable.map(async cal => {
        if (typeof cal.id !== 'string' || !cal.id) throw Error('Google Calendar returned an invalid calendar.');
        const rows = await paginate(token => tools.mcp__codex_apps__google_calendar_search_events({
            calendar_id: cal.id, ...window, timezone_str: timezone, max_results: 250, next_page_token: token
        }), 'events', 'Could not read every Google calendar.');
        const unique = new Map();
        for (const row of rows) {
            if (row.status === 'cancelled') continue;
            const start = row.start_date || row.start;
            startTime(start);
            unique.set(JSON.stringify([row.id, start]), {
                start, title: row.summary || row.display_title || 'Без названия',
                calendar: cal.summary_override || cal.summary || 'Календарь'
            });
        }
        return [...unique.values()];
    }));
    const events = groups.flat().sort((a, b) => startTime(a.start) - startTime(b.start) ||
        a.calendar.localeCompare(b.calendar, 'ru') || a.title.localeCompare(b.title, 'ru'));
    return { events, calendars: readable.length, freeBusyOnly: calendars.length - readable.length };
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
    const base64 = value => typeof value === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
    if (Object.keys(envelope).sort().join() !== 'data,iv,v,wrapped' || envelope.v !== 1 ||
        !base64(envelope.wrapped) || envelope.wrapped.length !== 512 ||
        !base64(envelope.iv) || envelope.iv.length !== 16 || !base64(envelope.data) || envelope.data.length < 24) {
        throw Error('Invalid encrypted envelope.');
    }
    return content;
}

async function deployed(commit, content) {
    // Match bytes via SHA-256 so the download never appears in logs.
    const url = pages + feedPath + '?commit=' + encodeURIComponent(commit);
    const cmd = 'curl -fsS --max-time 8 ' + quote(url) + ' | sha256sum';
    const wanted = await tools.exec_command({ cmd: "sha256sum <<'FOX_PRESS_CIPHERTEXT'\n" + content + 'FOX_PRESS_CIPHERTEXT' });
    if (wanted.exit_code !== 0) return false;
    const hash = wanted.output.trim().split(/\s+/)[0];
    if (!/^[a-f0-9]{64}$/.test(hash)) return false;
    for (let attempt = 0; attempt < 18; attempt++) {
        const live = await tools.exec_command({ cmd: (attempt ? 'sleep 5\n' : '') + 'set -o pipefail\n' + cmd });
        if (live.exit_code === 0 && live.output.trim().split(/\s+/)[0] === hash) return true;
    }
    return false;
}

return async function syncCalendar({ mode }) {
    if (!['test', 'sync'].includes(mode)) throw Error('Invalid calendar sync mode.');
    const now = new Date();
    const window = dayWindow(now);
    const [keyResult, existingResult] = await Promise.all([file(keyPath), file(feedPath)]);
    const jwk = expect(keyResult, 'Could not fetch the registered public key.');
    const existing = expect(existingResult, 'Could not fetch the existing encrypted feed.');
    if (jwk.sha !== keySha || typeof jwk.content !== 'string') throw Error('Public key has changed.');
    const sample = { generated: now.toISOString(), events: [
        { start: window.time_min, title: 'Тестовое событие', calendar: 'Тестовый календарь' }
    ] };
    // Validate the executor and the key before reading any personal records.
    const fixture = await encrypt(jwk.content, mode === 'test' ? 'self-test' : 'seal', sample);
    const stats = mode === 'sync' ? await collect(window) : { events: sample.events, calendars: 1, freeBusyOnly: 0 };
    const content = mode === 'sync' ? await encrypt(jwk.content, 'seal', { generated: now.toISOString(), events: stats.events }) : fixture;
    if (dayKey(new Date()) !== dayKey(now)) throw Error('Moscow date changed. Retry with the new date.');
    const keyAgain = expect(await file(keyPath), 'Could not recheck the public key.');
    if (keyAgain.sha !== keySha) throw Error('Public key changed during sync.');
    const receipt = expect(await tools.mcp__codex_apps__github_update_file({
        repository_full_name: repository, branch: 'main', path: feedPath, sha: existing.sha, content,
        message: mode === 'test' ? 'Test encrypted calendar delivery' : 'Refresh encrypted calendar'
    }), 'Could not commit the encrypted feed.');
    const commit = receipt.commit_sha;
    if (!/^[a-f0-9]{40}$/.test(commit)) throw Error('GitHub did not return a commit SHA.');
    return { commit, pages: await deployed(commit, content), calendars: stats.calendars, events: stats.events.length, freeBusyOnly: stats.freeBusyOnly };
};
