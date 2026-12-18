import { google } from 'googleapis';
import { oauth } from './auth.js';

const gmail = () => google.gmail({ version: 'v1', auth: oauth });

const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'cutt.ly'];
const KEYWORDS = [
    'verify your account', 'password', 'urgent', 'suspended',
    'підтвердіть', 'пароль', 'терміново',
];

const header = (m, name) =>
    m.payload.headers.find((h) => h.name.toLowerCase() === name)?.value ?? '';

const domainOf = (s) => /@([\w.-]+)/.exec(s)?.[1]?.toLowerCase() ?? '';

// Той самий домен або його піддомен (evilexample.com не належить example.com)
const sameDomain = (host, domain) => host === domain || host.endsWith(`.${domain}`);

function bodyText(part) {
    if (!part) return '';
    let out = '';
    if (part.body?.data && /^text\/(plain|html)/.test(part.mimeType)) {
        out += Buffer.from(part.body.data, 'base64url').toString('utf8') + '\n';
    }
    for (const p of part.parts ?? []) out += bodyText(p);
    return out;
}

export async function listMessages({ query = 'in:inbox', max = 10 } = {}) {
    const api = gmail();
    const { data } = await api.users.messages.list({
        userId: 'me', q: query, maxResults: max,
    });
    return Promise.all(
        (data.messages ?? []).map(async ({ id }) => {
            const { data: m } = await api.users.messages.get({
                userId: 'me', id, format: 'metadata',
                metadataHeaders: ['From', 'Subject', 'Date'],
            });
            return {
                id,
                from: header(m, 'from'),
                subject: header(m, 'subject'),
                date: header(m, 'date'),
                snippet: m.snippet,
            };
        })
    );
}

export async function checkPhishing({ id }) {
    const { data: m } = await gmail().users.messages.get({
        userId: 'me', id, format: 'full',
    });
    const from = header(m, 'from');
    const replyTo = header(m, 'reply-to');
    const auth = header(m, 'authentication-results');
    const body = bodyText(m.payload);
    const found = [];
    const add = (severity, detail) => found.push({ severity, detail });

    for (const k of ['spf', 'dkim', 'dmarc']) {
        const v = new RegExp(`${k}=(\\w+)`).exec(auth)?.[1];
        if (v && v !== 'pass') add('high', `${k.toUpperCase()}: ${v}`);
    }

    const fromDomain = domainOf(from);
    if (replyTo && domainOf(replyTo) !== fromDomain) {
        add('medium', `Reply-To з іншого домену: ${domainOf(replyTo)}`);
    }

    const urls = [...new Set(body.match(/https?:\/\/[^\s"'<>)]+/gi) ?? [])];
    for (const u of urls) {
        let host = '';
        try { host = new URL(u).hostname; } catch { continue; }
        if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
            add('high', `Посилання на IP-адресу: ${host}`);
        } else if (SHORTENERS.includes(host)) {
            add('medium', `Скорочене посилання: ${host}`);
        } else if (fromDomain && !sameDomain(host, fromDomain)) {
            add('low', `Домен посилання відрізняється від відправника: ${host}`);
        }
    }

    const lower = body.toLowerCase();
    const hits = KEYWORDS.filter((k) => lower.includes(k));
    if (hits.length) add('medium', `Тривожні фрази: ${hits.join(', ')}`);

    const high = found.filter((f) => f.severity === 'high').length;
    const medium = found.filter((f) => f.severity === 'medium').length;
    return {
        id,
        from,
        subject: header(m, 'subject'),
        indicators: found,
        suspicious: high > 0 || medium >= 2,
    };
}

export async function getMessageSummary({ id }) {
    const { data: m } = await gmail().users.messages.get({
        userId: 'me', id, format: 'metadata',
        metadataHeaders: ['From', 'Subject', 'Date'],
    });
    return { from: header(m, 'from'), subject: header(m, 'subject'), date: header(m, 'date') };
}

export async function quarantineMessage({ id }) {
    await gmail().users.messages.modify({
        userId: 'me',
        id,
        requestBody: { addLabelIds: ['SPAM'], removeLabelIds: ['INBOX'] },
    });
    return { id, status: 'quarantined' };
}