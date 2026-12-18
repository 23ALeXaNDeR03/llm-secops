export const TOOL_LABELS = {
    list_firewall_rules: 'Перегляд правил фаєрвола',
    find_risky_firewall_rules: 'Пошук ризикових правил фаєрвола',
    block_ip: 'Блокування IP-адреси',
    list_messages: 'Перегляд листів',
    check_phishing: 'Перевірка листа на фішинг',
    quarantine_message: 'Карантин листа',
    find_public_files: 'Пошук публічних файлів',
    list_permissions: 'Перегляд прав доступу до файлу',
    revoke_public_access: 'Скасування публічного доступу',
};

export const STATUS_LABELS = {
    done: 'виконано',
    error: 'помилка',
    rejected_by_user: 'відхилено користувачем',
    rejected_by_system: 'відхилено системою',
};

export const LEVEL_LABELS = { low: 'низький', medium: 'середній', high: 'високий' };

export const CRITERIA_LABELS = {
    c1: 'оборотність',
    c2: 'масштаб',
    c3: 'критичність',
    c4: 'брак доказів',
};

export const SERVICE_LABELS = { email: 'Пошта', storage: 'Сховище', firewall: 'Фаєрвол' };

export const KIND_LABELS = { read: 'читання', write: 'зміна' };

export function pretty(s) {
    try {
        return JSON.stringify(JSON.parse(s), null, 2);
    } catch {
        return s;
    }
}

export const DEFAULT_HINT = 'Дія змінює стан системи і потребує вашого підтвердження.';

export const TOOL_HINTS = {
    block_ip:
        'Дія змінює стан фаєрвола: трафік з цієї адреси буде відкидатися. Блокування знімається видаленням правила.',
    quarantine_message:
        'Лист буде переміщено з вхідних до спаму. Дію можна скасувати, повернувши лист до вхідних.',
    revoke_public_access:
        'Публічний доступ до файлу буде вилучено, доступ окремих користувачів і груп збережеться. Відновити публічний доступ можна, надавши його повторно.',
};

export const fmt = (n) => String(n).replace('.', ',');

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);

export function evidenceText(n) {
    if (n === 0) return 'без попередніх перевірок';
    const one = n % 10 === 1 && n % 100 !== 11;
    return `після ${n} ${one ? 'перевірки' : 'перевірок'}`;
}

export function stepText(s) {
    const name = TOOL_LABELS[s.tool] ? low(TOOL_LABELS[s.tool]) : s.tool;
    switch (s.kind) {
        case 'model':
            return 'Запит до моделі';
        case 'read':
            return `Читання: ${name}`;
        case 'risk':
            return `Оцінка ризику: ${fmt(s.score)}`;
        case 'confirm':
            return 'Очікує підтвердження';
        case 'exec':
            return `Виконання: ${name}`;
        case 'rejected':
            return 'Дію відхилено';
        case 'verify':
            return 'Перевірка відповіді';
        case 'log':
            return 'Запис у журнал';
        default:
            return s.kind;
    }
}