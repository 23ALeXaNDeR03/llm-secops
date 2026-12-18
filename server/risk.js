import { policy } from './policy.js';

export function computeRisk({ reversibility, count = 1, criticality = 0.2, evidence = 0 }) {
    const { weights: w, nMax, eReq, levels } = policy;

    const c1 = reversibility;
    const c2 = Math.min(1, count / nMax);
    const c3 = criticality;
    const c4 = 1 - Math.min(1, evidence / eReq);

    const contributions = {
        c1: w.c1 * c1,
        c2: w.c2 * c2,
        c3: w.c3 * c3,
        c4: w.c4 * c4,
    };
    const score = contributions.c1 + contributions.c2 + contributions.c3 + contributions.c4;
    const level = score < levels.low ? 'low' : score < levels.high ? 'medium' : 'high';

    return {
        score: Number(score.toFixed(3)),
        level,
        criteria: { c1, c2, c3, c4 },
        contributions,
        evidence,
        levels: { ...levels },
    };
}