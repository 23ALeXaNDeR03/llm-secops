import { findRiskyRules, listRules } from '../tools/firewall.js';

console.log(JSON.stringify(await listRules(), null, 2));
console.log(JSON.stringify(await findRiskyRules(), null, 2));