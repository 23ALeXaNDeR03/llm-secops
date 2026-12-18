import fs from 'node:fs/promises';
import { flushLog, LOG_BACKUP, LOG_FILE } from './log.js';

const TAIL_BYTES = 1024 * 1024;

const parse = (line) => {
    try {
        return JSON.parse(line);
    } catch {
        return null;
    }
};

// Читає лише кінець файлу, щоб час відповіді не зростав разом із журналом
async function readTail(file) {
    let handle;
    try {
        handle = await fs.open(file, 'r');
    } catch (e) {
        if (e.code === 'ENOENT') return [];
        throw e;
    }
    try {
        const { size } = await handle.stat();
        const length = Math.min(size, TAIL_BYTES);
        const buf = Buffer.alloc(length);
        await handle.read(buf, 0, length, size - length);
        let lines = buf.toString('utf8').split('\n');
        if (size > length) lines = lines.slice(1); // перший рядок міг обрізатися
        return lines.filter(Boolean).map(parse).filter(Boolean);
    } finally {
        await handle.close();
    }
}

export async function readJournal(limit = 200) {
    await flushLog(); // журнал показує і записи, які ще чекають у черзі
    let rows = await readTail(LOG_FILE);
    if (rows.length < limit) rows = [...(await readTail(LOG_BACKUP)), ...rows];
    return rows.slice(-limit).reverse();
}