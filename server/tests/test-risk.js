import { computeRisk } from '../risk.js';

// блокування однієї IP-адреси, два підтвердження
console.log(computeRisk({ reversibility: 0.4, count: 1, criticality: 0.2, evidence: 2 }));
// скасування публічного доступу до трьох файлів, одне підтвердження
console.log(computeRisk({ reversibility: 0.5, count: 3, criticality: 0.5, evidence: 1 }));