const BASE = () => process.env.FIREWALL_AGENT_URL || 'http://localhost:8080';

async function call(path, options = {}) {
    const res = await fetch(BASE() + path, {
        ...options,
        headers: {
            ...options.headers,
            Authorization: `Bearer ${process.env.FIREWALL_AGENT_TOKEN ?? ''}`,
        },
        signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('firewall agent rejected the access token');
    if (!res.ok) throw new Error(data.error || `firewall agent error ${res.status}`);
    return data;
}

const SENSITIVE = {
    21: 'FTP', 22: 'SSH', 23: 'Telnet', 445: 'SMB',
    3306: 'MySQL', 3389: 'RDP', 5432: 'PostgreSQL',
};

function describeRule(rule) {
    let port = null;
    let hasSource = false;
    let verdict = null;
    for (const e of rule.expr) {
        if (e.match) {
            const left = e.match.left?.payload;
            if (left?.field === 'dport') port = e.match.right;
            if (left?.field === 'saddr') hasSource = true;
        }
        if ('accept' in e) verdict = 'accept';
        if ('drop' in e) verdict = 'drop';
    }
    return { port, hasSource, verdict };
}

export async function listRules() {
    return call('/rules');
}

export async function findRiskyRules() {
    const { rules } = await listRules();
    const risky = [];
    for (const r of rules) {
        const { port, hasSource, verdict } = describeRule(r);
        if (verdict !== 'accept' || hasSource) continue;
        if (port === null) {
            risky.push({ handle: r.handle, reason: 'accepts all traffic without restrictions' });
        } else if (SENSITIVE[port]) {
            risky.push({ handle: r.handle, port, reason: `${SENSITIVE[port]} (port ${port}) is open to any source` });
        }
    }
    return { risky, checked: rules.length };
}

export async function blockIp({ ip }) {
    return call('/block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip }),
    });
}