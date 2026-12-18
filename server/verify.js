const IP = /\b\d{1,3}(?:\.\d{1,3}){3}\b(?!\/)/g;
const GMAIL_ID = /\b[0-9a-f]{16}\b/g;
const DRIVE_ID = /\b[A-Za-z0-9_-]{25,}\b/g;

const ACTION_CLAIMS = [
    { tool: 'block_ip', re: /(?<!не\s)(заблоковано|заблокував)/i },
    {
        tool: 'quarantine_message',
        re: /(?<!не\s)(переміщено до (карантину|спаму)|переміщено в спам|у карантині)/i,
    },
    {
        tool: 'revoke_public_access',
        re: /(?<!не\s)(публічн\w+ доступ\w* (було )?(скасовано|закрито|вилучено)|скасовано публічн\w+ доступ)/i,
    },
];

export function verifyClaims({ text, messages, calls }) {
    const corpus = messages
        .map((m) => (m.role === 'assistant' ? JSON.stringify(m.toolCalls ?? '') : String(m.content ?? '')))
        .join('\n');
    const issues = [];

    const values = new Set([
        ...(text.match(IP) ?? []),
        ...(text.match(GMAIL_ID) ?? []),
        ...(text.match(DRIVE_ID) ?? []),
    ]);
    for (const v of values) {
        if (!corpus.includes(v)) issues.push(`значення ${v} відсутнє в даних інструментів`);
    }

    const done = new Set(calls.filter((c) => c.status === 'done').map((c) => c.name));
    for (const { tool, re } of ACTION_CLAIMS) {
        if (re.test(text) && !done.has(tool)) {
            issues.push(`заявлено дію ${tool}, але успішного виклику не було`);
        }
    }

    return { ok: issues.length === 0, issues };
}