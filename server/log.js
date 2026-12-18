import { appendFile, mkdir, rename, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const LOG_DIR = fileURLToPath(new URL('./logs/', import.meta.url));
export const LOG_FILE = `${LOG_DIR}calls.jsonl`;
export const LOG_BACKUP = `${LOG_DIR}calls.1.jsonl`;

const MAX_BYTES = 5 * 1024 * 1024;

let queue = Promise.resolve();

async function write(line) {
    await mkdir(LOG_DIR, { recursive: true });
    const size = await stat(LOG_FILE).then((s) => s.size, () => 0);
    // Ротація: поточний файл стає резервним, попередній резервний замінюється
    if (size > MAX_BYTES) await rename(LOG_FILE, LOG_BACKUP);
    await appendFile(LOG_FILE, line, { mode: 0o600 });
}

// Запис іде у фоні по черзі: повільний диск не затримує відповідь користувачу,
// а порядок записів зберігається
export function writeLog(entry) {
    let line;
    try {
        line = `${JSON.stringify(entry)}\n`;
    } catch (e) {
        console.error('journal: запис не серіалізується:', e.message);
        return;
    }
    queue = queue.then(() => write(line)).catch((e) => console.error('journal: помилка запису:', e.message));
}

// Чекає завершення всіх записів, які вже поставлено в чергу
export const flushLog = () => queue;

// Перед зупинкою сервера дописуємо те, що ще в черзі
for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => flushLog().finally(() => process.exit(0)));
}