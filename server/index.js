import cors from 'cors';
import 'dotenv/config';
import express from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { finishLogin, isConnected, loadToken, loginUrl } from './google/auth.js';
import { readJournal } from './journal.js';
import { defaultModel, isAllowed, models } from './models.js';
import { handleRequest } from './orchestrator.js';
import { policy } from './policy.js';
import { checkServices } from './services.js';
import { getTool, tools } from './tools/registry.js';

const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '127.0.0.1';
const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

const app = express();

// Захист від DNS rebinding: приймаємо лише запити, адресовані локальному хосту
app.use((req, res, next) => {
    if (!ALLOWED_HOSTS.has(req.headers.host)) {
        return res.status(403).json({ error: 'forbidden host' });
    }
    next();
});
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());

const MAX_TEXT = 2000;
const MAX_SESSIONS = 20;
const MAX_HISTORY = 40;
const MAX_ITEMS = 300;
const SESSION_ID = /^[\w-]{1,64}$/;

const sessions = new Map();
const pending = new Map();

function getSession(id) {
    if (!sessions.has(id)) {
        if (sessions.size >= MAX_SESSIONS) {
            // Видаляємо найстарішу сесію, яка не виконує запит
            for (const [key, s] of sessions) {
                if (!s.busy) {
                    sessions.delete(key);
                    break;
                }
            }
        }
        sessions.set(id, { history: [], items: [], busy: false });
    }
    return sessions.get(id);
}

// Обрізає історію для моделі, не розриваючи пару «виклик інструмента — результат»:
// історія завжди починається з повідомлення користувача
function trimHistory(messages, max = MAX_HISTORY) {
    if (messages.length <= max) return messages;
    let start = messages.length - max;
    while (start < messages.length && messages[start].role !== 'user') start++;
    return start < messages.length ? messages.slice(start) : messages;
}

app.get('/models', (req, res) => res.json({ models, default: defaultModel }));

app.get('/settings', (req, res) => {
    let provider = 'api.openai.com';
    try {
        provider = new URL(process.env.LLM_BASE_URL).host;
    } catch {
        /* використовується значення за замовчуванням */
    }
    res.json({
        llm: { provider, defaultModel, models },
        policy: {
            weights: policy.weights,
            levels: policy.levels,
            nMax: policy.nMax,
            eReq: policy.eReq,
            maxSteps: policy.maxSteps,
            forbidden: policy.forbidden.map(({ tool, reason }) => ({ tool, reason })),
        },
    });
});

app.get('/history', (req, res) => {
    const id = req.query.sessionId ?? 'default';
    if (typeof id !== 'string' || !SESSION_ID.test(id)) {
        return res.status(400).json({ error: 'invalid session id' });
    }
    res.json(sessions.get(id)?.items ?? []);
});

app.post('/clear', (req, res) => {
    const id = req.body?.sessionId ?? 'default';
    if (typeof id !== 'string' || !SESSION_ID.test(id)) {
        return res.status(400).json({ error: 'invalid session id' });
    }
    if (sessions.get(id)?.busy) return res.status(409).json({ error: 'request in progress' });
    sessions.delete(id);
    res.json({ ok: true });
});

app.get('/services', async (req, res) => {
    try {
        res.json(await checkServices());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get('/tools', (req, res) => {
    res.json(
        tools.map(({ name, service, kind, description }) => ({
            name,
            service,
            kind,
            description,
            requiresConfirmation: kind === 'write',
        }))
    );
});

app.get('/journal', async (req, res) => {
    try {
        const rows = await readJournal(300);
        const checks = new Map(
            rows
                .filter((e) => e.type === 'verification')
                .map((e) => [e.requestId, { ok: e.ok, issues: e.issues }])
        );
        res.json(
            rows
                .filter((e) => e.type !== 'verification')
                .map((e) => {
                    const t = getTool(e.tool);
                    return {
                        ...e,
                        service: t?.service,
                        kind: t?.kind,
                        verification: checks.get(e.requestId) ?? null,
                    };
                })
        );
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/chat', async (req, res) => {
    const { sessionId = 'default', text, model } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: 'empty text' });
    }
    if (text.length > MAX_TEXT) {
        return res.status(400).json({ error: `text is longer than ${MAX_TEXT} characters` });
    }
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) {
        return res.status(400).json({ error: 'invalid session id' });
    }
    if (model !== undefined && !isAllowed(model)) {
        return res.status(400).json({ error: 'model not allowed' });
    }

    const session = getSession(sessionId);
    if (session.busy) return res.status(409).json({ error: 'request in progress' });
    session.busy = true;
    session.items.push({ type: 'user', text });

    res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
    });
    res.flushHeaders();
    const send = (event, data) =>
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    const ac = new AbortController();
    const mine = new Set();

    const record = (event, data) => {
        if (ac.signal.aborted) return;
        if (event === 'call') session.items.push({ type: 'calls', calls: [data] });
        if (event === 'reply') {
            session.items.push({ type: 'bot', text: data.text, verification: data.verification });
        }
        if (event === 'error') session.items.push({ type: 'error', text: data.message });
    };
    const emit = (event, data) => {
        record(event, data);
        send(event, data);
    };

    res.on('close', () => {
        if (!res.writableFinished) {
            ac.abort();
            session.items.push({ type: 'stopped' });
        }
        for (const id of mine) {
            const entry = pending.get(id);
            if (entry) {
                entry.item.state = 'cancelled';
                entry.resolve(false);
                pending.delete(id);
            }
        }
    });

    const confirm = ({ tool, args, risk, context }) =>
        new Promise((resolve) => {
            if (ac.signal.aborted) return resolve(false);
            const id = randomUUID();
            const item = { type: 'confirm', id, tool, args, risk, context, state: 'wait' };
            session.items.push(item);
            mine.add(id);
            pending.set(id, { resolve, item });
            send('confirm', { id, tool, args, risk, context });
        });

    try {
        const result = await handleRequest({
            text,
            history: session.history,
            confirm,
            onEvent: emit,
            signal: ac.signal,
            model,
        });
        if (!ac.signal.aborted) {
            session.history = trimHistory(result.messages);
            emit('reply', { text: result.text, verification: result.verification });
        }
    } catch (e) {
        if (!ac.signal.aborted) emit('error', { message: e.message });
    } finally {
        session.busy = false;
        if (session.items.length > MAX_ITEMS) session.items.splice(0, session.items.length - MAX_ITEMS);
        res.end();
    }
});

app.post('/decision', (req, res) => {
    const { id, approve } = req.body ?? {};
    const entry = pending.get(id);
    if (!entry) return res.status(404).json({ error: 'unknown id' });
    pending.delete(id);
    entry.item.state = approve === true ? 'approved' : 'rejected';
    entry.resolve(approve === true);
    res.json({ ok: true });
});

loadToken();

let oauthState = null;

app.get('/auth/login', (req, res) => {
    oauthState = randomBytes(16).toString('hex');
    res.redirect(loginUrl(oauthState));
});

app.get('/auth/callback', async (req, res) => {
    const { code, state } = req.query;
    const valid = oauthState !== null && state === oauthState;
    oauthState = null;
    if (!valid || typeof code !== 'string') {
        return res.status(400).type('text').send('Некоректний запит входу');
    }
    try {
        await finishLogin(code);
        res.redirect('http://localhost:5173');
    } catch (e) {
        console.error('oauth error:', e.message);
        res.status(500).type('text').send('Помилка входу');
    }
});

app.get('/auth/status', (req, res) => res.json({ google: isConnected() }));

app.listen(PORT, HOST, () => console.log(`server on ${HOST}:${PORT}`));