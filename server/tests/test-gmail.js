import 'dotenv/config';
import { loadToken } from '../google/auth.js';
import { checkPhishing, listMessages } from '../google/gmail.js';

loadToken();
const list = await listMessages();
console.log(list);
for (const m of list.slice(0, 2)) console.log(await checkPhishing({ id: m.id }));