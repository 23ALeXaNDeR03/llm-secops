import { setScript } from '../llm/provider.js';
import { handleRequest } from '../orchestrator.js';

setScript([
    { toolCalls: [{ id: '1', name: 'find_risky_firewall_rules', args: {} }] },
    { toolCalls: [{ id: '2', name: 'block_ip', args: { ip: '203.0.113.7' } }] },
    { text: 'Знайдено ризиковане правило SSH; адресу заблоковано.', toolCalls: [] },
]);

const result = await handleRequest({
    text: 'Перевір фаєрвол і заблокуй підозрілу адресу 203.0.113.7',
    confirm: async (req) => {
        console.log('ПІДТВЕРДЖЕННЯ:', JSON.stringify(req));
        return true;
    },
});
console.log(result.calls);
console.log(result.text);