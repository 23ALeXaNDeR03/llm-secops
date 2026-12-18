import Ajv from 'ajv';
import express from 'express';
import { execFile } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import net from 'node:net';
import { promisify } from 'node:util';

const run = promisify(execFile);
const nft = (...args) => run('nft', args);

const ajv = new Ajv({ allErrors: true });
const validateIp = ajv.compile({
    type: 'object',
    properties: { ip: { type: 'string', maxLength: 15 } },
    required: ['ip'],
    additionalProperties: false,
});

const TOKEN = process.env.AGENT_TOKEN;
if (!TOKEN || TOKEN.length < 32) {
    console.error('AGENT_TOKEN is not set or shorter than 32 characters');
    process.exit(1);
}
const digest = (s) => createHash('sha256').update(s).digest();
const TOKEN_DIGEST = digest(TOKEN);

const PROTECTED = (process.env.PROTECTED_IPS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

function isForbidden(ip) {
    const first = Number(ip.split('.')[0]);
    return first === 0 || first === 127 || first >= 224 || PROTECTED.includes(ip);
}

// Адреса, з якої надійшов запит: її блокування відрізало б керування агентом
const callerIp = (req) => (req.socket.remoteAddress || '').replace(/^::ffff:/, '');

async function getRules() {
    const { stdout } = await nft('-j', 'list', 'chain', 'inet', 'fw', 'input');
    return JSON.parse(stdout).nftables.filter((x) => x.rule).map((x) => x.rule);
}

function findBlock(rules, ip) {
    return rules.find((r) => {
        const s = JSON.stringify(r.expr);
        return s.includes(`"right":"${ip}"`) && s.includes('"drop"');
    });
}

async function seed() {
    await nft('add', 'table', 'inet', 'fw');
    await nft('add', 'chain', 'inet', 'fw', 'input',
        '{ type filter hook input priority 0 ; policy accept ; }');
    if ((await getRules()).length === 0) {
        await nft('add', 'rule', 'inet', 'fw', 'input', 'tcp', 'dport', '22', 'accept');
    }
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1kb' }));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Усі решта маршрутів потребують спільного секрету
app.use((req, res, next) => {
    const header = req.get('authorization') || '';
    const given = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!timingSafeEqual(digest(given), TOKEN_DIGEST)) {
        return res.status(401).json({ error: 'unauthorized' });
    }
    next();
});

app.get('/rules', async (req, res) => {
    try {
        res.json({ rules: await getRules() });
    } catch (e) {
        res.status(500).json({ error: 'nft failed' });
    }
});

app.post('/block', async (req, res) => {
    if (!validateIp(req.body)) return res.status(400).json({ error: 'invalid parameters' });
    const { ip } = req.body;
    if (!net.isIPv4(ip) || isForbidden(ip) || ip === callerIp(req)) {
        return res.status(422).json({ error: 'address not allowed' });
    }
    try {
        const existing = findBlock(await getRules(), ip);
        if (existing) return res.json({ ip, status: 'already_blocked', handle: existing.handle });
        await nft('insert', 'rule', 'inet', 'fw', 'input', 'ip', 'saddr', ip, 'drop');
        const created = findBlock(await getRules(), ip);
        res.status(201).json({ ip, status: 'blocked', handle: created?.handle });
    } catch (e) {
        res.status(500).json({ error: 'nft failed' });
    }
});

app.delete('/block/:ip', async (req, res) => {
    const { ip } = req.params;
    if (!net.isIPv4(ip)) return res.status(400).json({ error: 'invalid parameters' });
    try {
        const rule = findBlock(await getRules(), ip);
        if (!rule) return res.status(404).json({ error: 'rule not found' });
        await nft('delete', 'rule', 'inet', 'fw', 'input', 'handle', String(rule.handle));
        res.json({ ip, status: 'unblocked' });
    } catch (e) {
        res.status(500).json({ error: 'nft failed' });
    }
});

app.use((err, req, res, next) => {
    res.status(400).json({ error: 'invalid request' });
});

await seed();
app.listen(8080, '0.0.0.0', () => console.log('firewall-agent on :8080'));