import { google } from 'googleapis';
import { isConnected, oauth } from './google/auth.js';

const short = (s) => s.split('/').pop();

async function probe(fn) {
    try {
        return { ok: true, ...(await fn()) };
    } catch (e) {
        return { ok: false, error: e.message };
    }
}

async function checkFirewall() {
    const url = process.env.FIREWALL_AGENT_URL;
    const headers = { Authorization: `Bearer ${process.env.FIREWALL_AGENT_TOKEN ?? ''}` };
    try {
        // Стан і кількість правил запитуємо одночасно
        const [health, rules] = await Promise.all([
            fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) }),
            fetch(`${url}/rules`, { headers, signal: AbortSignal.timeout(3000) })
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null), // кількість правил необов'язкова
        ]);
        if (!health.ok) throw new Error(`HTTP ${health.status}`);
        return { ok: true, url, rules: rules?.rules?.length };
    } catch (e) {
        return { ok: false, url, error: 'Агент недоступний' };
    }
}

export async function checkServices() {
    const scopes = (oauth.credentials?.scope ?? '').split(' ').filter(Boolean).map(short);
    const connected = isConnected();

    const [email, storage, firewall] = await Promise.all([
        connected
            ? probe(async () => {
                const { data } = await google
                    .gmail({ version: 'v1', auth: oauth })
                    .users.getProfile({ userId: 'me' });
                return { account: data.emailAddress };
            })
            : { ok: false, error: 'Не авторизовано' },
        connected
            ? probe(async () => {
                const { data } = await google
                    .drive({ version: 'v3', auth: oauth })
                    .about.get({ fields: 'user(emailAddress)' });
                return { account: data.user?.emailAddress };
            })
            : { ok: false, error: 'Не авторизовано' },
        checkFirewall(),
    ]);

    return {
        email: { ...email, scopes: scopes.filter((s) => s.startsWith('gmail')) },
        storage: { ...storage, scopes: scopes.filter((s) => s.startsWith('drive')) },
        firewall,
    };
}