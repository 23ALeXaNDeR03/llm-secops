import { getTool, toolDescriptions } from '../tools/registry.js';

console.log(toolDescriptions().map((t) => t.name));

const t = getTool('block_ip');
console.log(t.validate({ ip: '203.0.113.5' }));   // true
console.log(t.validate({ ip: 5, extra: 1 }));      // false