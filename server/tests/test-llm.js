import 'dotenv/config';
import { handleRequest } from '../orchestrator.js';

const result = await handleRequest({
    text: 'Перевір фаєрвол на ризиковані правила і розкажи, що знайшов.',
    confirm: async (req) => {
        console.log('ПІДТВЕРДЖЕННЯ:', JSON.stringify(req));
        return false;
    },
});
console.log(result.calls);
console.log(result.text);