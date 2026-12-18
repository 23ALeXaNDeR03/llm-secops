import Ajv from 'ajv';
import { findPublicFiles, getFileSummary, listPermissions, revokePublicAccess } from '../google/drive.js';
import { checkPhishing, getMessageSummary, listMessages, quarantineMessage } from '../google/gmail.js';
import { blockIp, findRiskyRules, listRules } from './firewall.js';

const ajv = new Ajv({ allErrors: true });
const noParams = { type: 'object', properties: {}, additionalProperties: false };

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4_PATTERN = `^(?:${OCTET}\\.){3}${OCTET}$`;

// Текст із зовнішніх джерел (тема листа, назва файлу) показуємо користувачеві лише як
// звичайний рядок: без керівних символів і символів зміни напрямку тексту, обмеженої довжини
export const clip = (value, max = 120) => {
    const s = String(value ?? '')
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return s.length > max ? `${s.slice(0, max)}…` : s;
};

const ROLES = { reader: 'перегляд', commenter: 'коментування', writer: 'редагування' };

export const tools = [
    {
        name: 'list_firewall_rules',
        service: 'firewall',
        kind: 'read',
        description: 'Returns all rules of the firewall input chain.',
        parameters: noParams,
        handler: () => listRules(),
    },
    {
        name: 'find_risky_firewall_rules',
        service: 'firewall',
        kind: 'read',
        description: 'Finds firewall rules that expose sensitive ports (SSH, RDP, SMB, databases) to any source.',
        parameters: noParams,
        handler: () => findRiskyRules(),
    },
    {
        name: 'block_ip',
        service: 'firewall',
        kind: 'write',
        reversibility: 0.4,
        criticality: 0.2,
        description: 'Blocks all incoming traffic from one IPv4 address.',
        parameters: {
            type: 'object',
            properties: { ip: { type: 'string', pattern: IPV4_PATTERN, description: 'IPv4 address to block' } },
            required: ['ip'],
            additionalProperties: false,
        },
        handler: (args) => blockIp(args),
    },
    {
        name: 'list_messages',
        service: 'email',
        kind: 'read',
        description: 'Lists recent emails (sender, subject, date, snippet). Optional Gmail search query, default is the inbox.',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', maxLength: 200, description: 'Gmail search query, e.g. "in:inbox is:unread"' },
                max: { type: 'integer', minimum: 1, maximum: 20, description: 'Maximum number of messages' },
            },
            additionalProperties: false,
        },
        handler: (args) => listMessages(args),
    },
    {
        name: 'check_phishing',
        service: 'email',
        kind: 'read',
        description: 'Checks one email for phishing indicators: SPF/DKIM/DMARC results, Reply-To mismatch, suspicious links, alarming phrases.',
        parameters: {
            type: 'object',
            properties: { id: { type: 'string', pattern: '^[0-9a-f]{10,20}$', description: 'Message id from list_messages' } },
            required: ['id'],
            additionalProperties: false,
        },
        handler: (args) => checkPhishing(args),
    },
    {
        name: 'quarantine_message',
        service: 'email',
        kind: 'write',
        reversibility: 0.2,
        criticality: 0.2,
        description: 'Moves one email from the inbox to Spam. The message is not deleted and can be restored.',
        parameters: {
            type: 'object',
            properties: { id: { type: 'string', pattern: '^[0-9a-f]{10,20}$', description: 'Message id from list_messages' } },
            required: ['id'],
            additionalProperties: false,
        },
        describe: async ({ id }) => {
            const m = await getMessageSummary({ id });
            return [
                { label: 'Відправник', value: clip(m.from) || '—' },
                { label: 'Тема', value: clip(m.subject) || '(без теми)' },
                { label: 'Дата', value: clip(m.date) || '—' },
            ];
        },
        handler: (args) => quarantineMessage(args),
    },
    {
        name: 'find_public_files',
        service: 'storage',
        kind: 'read',
        description: 'Finds Google Drive files that are accessible to anyone with the link or publicly searchable.',
        parameters: {
            type: 'object',
            properties: { max: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum number of files' } },
            additionalProperties: false,
        },
        handler: (args) => findPublicFiles(args),
    },
    {
        name: 'list_permissions',
        service: 'storage',
        kind: 'read',
        description: 'Lists sharing permissions (who has access and with which role) of one Google Drive file.',
        parameters: {
            type: 'object',
            properties: { fileId: { type: 'string', pattern: '^[A-Za-z0-9_-]{10,100}$', description: 'File id from find_public_files' } },
            required: ['fileId'],
            additionalProperties: false,
        },
        handler: (args) => listPermissions(args),
    },
    {
        name: 'revoke_public_access',
        service: 'storage',
        kind: 'write',
        reversibility: 0.5,
        criticality: 0.5,
        description: 'Removes public (anyone with the link) access from one Google Drive file. Access of specific people stays.',
        parameters: {
            type: 'object',
            properties: { fileId: { type: 'string', pattern: '^[A-Za-z0-9_-]{10,100}$', description: 'File id from find_public_files' } },
            required: ['fileId'],
            additionalProperties: false,
        },
        describe: async ({ fileId }) => {
            const f = await getFileSummary({ fileId });
            const access = f.publicRoles.length
                ? `будь-хто з посиланням: ${f.publicRoles.map((x) => ROLES[x] ?? x).join(', ')}`
                : 'публічного доступу не знайдено';
            return [
                { label: 'Файл', value: clip(f.name) || '—' },
                { label: 'Тип', value: clip(f.mimeType) || '—' },
                { label: 'Власник', value: clip(f.owner) || '—' },
                { label: 'Публічний доступ', value: access },
            ];
        },
        handler: (args) => revokePublicAccess(args),
    },
];

for (const t of tools) t.validate = ajv.compile(t.parameters);

export const getTool = (name) => tools.find((t) => t.name === name);

export const toolDescriptions = () =>
    tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));