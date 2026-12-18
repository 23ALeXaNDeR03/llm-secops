import 'dotenv/config';

const protectedIps = (process.env.PROTECTED_IPS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const isReserved = (ip) => {
    const first = Number(ip.split('.')[0]);
    return first === 0 || first === 127 || first >= 224;
};

export const policy = {
    weights: { c1: 0.483, c2: 0.157, c3: 0.272, c4: 0.088 },
    levels: { low: 0.33, high: 0.66 },
    nMax: 10,
    eReq: 2,
    maxSteps: 6,
    forbidden: [
        {
            tool: 'block_ip',
            reason: 'IP-адреса зарезервована або захищена політикою',
            test: ({ ip }) => isReserved(ip) || protectedIps.includes(ip),
        },
    ],
};