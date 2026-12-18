import 'dotenv/config';

const parse = () =>
    (process.env.LLM_MODELS ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
            const [id, label] = s.split('|');
            return { id: id.trim(), label: (label ?? id).trim() };
        });

export const models = parse();
export const defaultModel = process.env.LLM_MODEL ?? models[0]?.id;

if (defaultModel && !models.some((m) => m.id === defaultModel)) {
    models.unshift({ id: defaultModel, label: defaultModel });
}

export const isAllowed = (id) => models.some((m) => m.id === id);