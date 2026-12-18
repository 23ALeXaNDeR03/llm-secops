import { verifyClaims } from '../verify.js';

const messages = [
    { role: 'user', content: 'Заблокуй 1.2.3.4' },
    { role: 'tool', content: '{"ip":"1.2.3.4"}' },
];
console.log(verifyClaims({ text: 'IP 1.2.3.4 заблоковано, також 5.6.7.8', messages, calls: [] }));