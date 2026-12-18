import { randomUUID } from 'node:crypto';
import { callModel } from './llm/provider.js';
import { writeLog } from './log.js';
import { policy } from './policy.js';
import { computeRisk } from './risk.js';
import { getTool, toolDescriptions } from './tools/registry.js';
import { verifyClaims } from './verify.js';

const RESULT_LIMIT = 2000;

const shorten = (output) => {
    const s = JSON.stringify(output) ?? '';
    return s.length > RESULT_LIMIT ? `${s.slice(0, RESULT_LIMIT)}…` : s;
};

// Відомості про ціль дії (тема листа, назва файлу), щоб користувач підтверджував не лише ідентифікатор
async function describeTarget(tool, args) {
    if (!tool.describe) return null;
    try {
        return { items: await tool.describe(args) };
    } catch {
        return { unavailable: true };
    }
}

async function processCall(call, confirm, ctx) {
    const entry = {
        time: new Date().toISOString(),
        requestId: ctx.requestId,
        tool: call.name,
        args: call.args,
        model: ctx.model,
    };
    const step = (kind, extra = {}) => ctx.onEvent('step', { kind, tool: call.name, ...extra });
    const finish = async (status, output) => {
        entry.status = status;
        entry.result = shorten(output);
        const logged = performance.now();
        await writeLog(entry);
        ctx.logMs += performance.now() - logged;
        return { status, output, result: entry.result };
    };

    const tool = getTool(call.name);
    if (!tool) return finish('rejected_by_system', { error: 'unknown tool' });
    if (!tool.validate(call.args)) return finish('rejected_by_system', { error: 'invalid parameters' });

    const rule = policy.forbidden.find((r) => r.tool === call.name && r.test(call.args));
    if (rule) {
        entry.reason = rule.reason;
        return finish('rejected_by_system', { error: `forbidden by policy: ${rule.reason}` });
    }

    if (tool.kind === 'write') {
        entry.risk = computeRisk({
            reversibility: tool.reversibility,
            count: 1,
            criticality: tool.criticality,
            evidence: ctx.reads,
        });
        step('risk', { score: entry.risk.score });
        const context = await describeTarget(tool, call.args);
        if (context) entry.context = context;
        step('confirm');
        const asked = performance.now();
        const approved = await confirm({ tool: call.name, args: call.args, risk: entry.risk, context });
        ctx.confirmMs += performance.now() - asked;
        if (!approved) {
            step('rejected');
            return finish('rejected_by_user', { error: 'rejected by user' });
        }
        step('exec');
    } else {
        step('read');
    }

    const started = performance.now();
    try {
        const output = await tool.handler(call.args);
        entry.ms = Math.round(performance.now() - started);
        if (tool.kind === 'read') ctx.reads++;
        return await finish('done', output);
    } catch (e) {
        entry.ms = Math.round(performance.now() - started);
        return finish('error', { error: e.message });
    }
}

export async function handleRequest({ text, history = [], confirm, onEvent = () => { }, signal, model }) {
    const messages = [...history, { role: 'user', content: text }];
    const calls = [];
    const ctx = {
        reads: 0,
        confirmMs: 0,
        logMs: 0,
        model: model ?? process.env.LLM_MODEL,
        requestId: randomUUID(),
        onEvent,
    };
    const started = performance.now();
    let modelMs = 0;
    let toolMs = 0;
    let verifyMs = 0;
    const stopped = () => ({
        text: 'Генерацію зупинено.',
        messages,
        calls,
        verification: { ok: true, issues: [] },
        stopped: true,
    });

    for (let step = 0; step < policy.maxSteps; step++) {
        if (signal?.aborted) return stopped();
        onEvent('step', { kind: 'model' });
        const asked = performance.now();
        const reply = await callModel(messages, toolDescriptions(), { signal, model });
        modelMs += performance.now() - asked;
        if (!reply.toolCalls?.length) {
            onEvent('step', { kind: 'verify' });
            const verifying = performance.now();
            const verification = verifyClaims({ text: reply.text ?? '', messages, calls });
            verifyMs = performance.now() - verifying;
            onEvent('step', { kind: 'log' });
            await writeLog({
                time: new Date().toISOString(),
                type: 'verification',
                requestId: ctx.requestId,
                model: ctx.model,
                ok: verification.ok,
                issues: verification.issues,
                // toolMs: опис цілі, виконання інструментів і запис у журнал без очікування підтвердження;
                // logMs входить до toolMs; різниця totalMs і суми полів — інший час обробки на сервері
                timing: {
                    modelMs: Math.round(modelMs),
                    toolMs: Math.round(toolMs),
                    confirmMs: Math.round(ctx.confirmMs),
                    verifyMs: Math.round(verifyMs),
                    logMs: Math.round(ctx.logMs),
                    totalMs: Math.round(performance.now() - started),
                },
            });
            messages.push({ role: 'assistant', content: reply.text });
            const finalText = verification.ok
                ? reply.text
                : `${reply.text}\n\n**Не підтверджено даними інструментів:** ${verification.issues.join('; ')}`;
            return { text: finalText, messages, calls, verification };
        }
        messages.push({ role: 'assistant', content: reply.text ?? '', toolCalls: reply.toolCalls });
        const batch = reply.toolCalls;
        for (let i = 0; i < batch.length;) {
            if (signal?.aborted) return stopped();
            // Послідовні читальні виклики незалежні, тому виконуються паралельно;
            // змінювальні йдуть по одному, кожен після підтвердження
            let end = i;
            while (end < batch.length && getTool(batch[end].name)?.kind === 'read') end++;
            const group = end > i ? batch.slice(i, end) : [batch[i]];
            const phase = performance.now();
            const confirmBefore = ctx.confirmMs;
            const done = await Promise.all(group.map((call) => processCall(call, confirm, ctx)));
            toolMs += performance.now() - phase - (ctx.confirmMs - confirmBefore);
            group.forEach((call, k) => {
                const { status, output, result } = done[k];
                const info = { name: call.name, args: call.args, status };
                calls.push(info);
                onEvent('call', { ...info, result });
                messages.push({ role: 'tool', toolCallId: call.id, content: JSON.stringify(output) });
            });
            i += group.length;
        }
    }
    return { text: 'Досягнуто ліміт кроків.', messages, calls, verification: { ok: true, issues: [] } };
}