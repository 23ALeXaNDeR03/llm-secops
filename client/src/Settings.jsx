import { useEffect, useState } from 'react';
import { cap, CRITERIA_LABELS, fmt, TOOL_LABELS } from './labels.js';

function Row({ label, children }) {
    return (
        <div className="row-kv">
            <span className="k">{label}</span>
            <span className="v">{children}</span>
        </div>
    );
}

export default function Settings({ api }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        fetch(`${api}/settings`)
            .then((r) => r.json())
            .then(setData)
            .catch((e) => setError(e.message));
    }, [api]);

    if (error) return <div className="page settings"><div className="msg error">{error}</div></div>;
    if (!data) return <div className="page settings">Завантаження…</div>;

    const { llm, policy } = data;
    const { low, high } = policy.levels;

    return (
        <div className="page settings">
            <h2>Конфігурація</h2>
            <p className="note">
                Параметри моделі та політики безпеки задаються на сервері (.env, policy.js) і не
                змінюються з інтерфейсу, щоб обмеження не можна було послабити з чату. Модель для
                запиту обирається під полем введення.
            </p>

            <div className="set-grid">
                <section className="card set-card">
                    <h3>Модель</h3>
                    <Row label="Постачальник">{llm.provider}</Row>
                    <Row label="За замовчуванням">
                        <span className="mono">{llm.defaultModel}</span>
                    </Row>
                    <Row label="Доступні моделі">
                        <span className="chips">
                            {llm.models.map((m) => (
                                <span key={m.id} className="chip">{m.label}</span>
                            ))}
                        </span>
                    </Row>
                </section>

                <section className="card set-card">
                    <h3>Політика: ризик</h3>
                    <div className="sub">Ваги критеріїв</div>
                    {Object.entries(policy.weights).map(([k, v]) => (
                        <div key={k} className="weight">
                            <span className="wl">{cap(CRITERIA_LABELS[k])}</span>
                            <span className="meter"><span style={{ width: `${Math.round(v * 100)}%` }} /></span>
                            <span className="wv">{fmt(v)}</span>
                        </div>
                    ))}

                    <div className="sub">Пороги рівнів</div>
                    <div className="scale">
                        <span className="s-low" style={{ width: `${low * 100}%` }} />
                        <span className="s-mid" style={{ width: `${(high - low) * 100}%` }} />
                        <span className="s-high" style={{ width: `${(1 - high) * 100}%` }} />
                    </div>
                    <div className="scale-cap">
                        <span>низький: менше {fmt(low)}</span>
                        <span>середній: до {fmt(high)}</span>
                        <span>високий: від {fmt(high)}</span>
                    </div>

                    <Row label="Нормувальні параметри">
                        n<sub>max</sub> = {policy.nMax} об'єктів; e<sub>req</sub> = {policy.eReq} читання
                    </Row>
                </section>

                <section className="card set-card">
                    <h3>Політика: виконання</h3>
                    <Row label="Підтвердження змінювальних дій">завжди</Row>
                    <Row label="Ліміт кроків одного запиту">{policy.maxSteps}</Row>
                    <div className="sub">Заборонені дії</div>
                    {policy.forbidden.length === 0 ? (
                        <div className="v">немає</div>
                    ) : (
                        <ul className="forbidden">
                            {policy.forbidden.map((f, i) => (
                                <li key={i}>
                                    <b>{TOOL_LABELS[f.tool] ?? f.tool}</b>
                                    <span>{f.reason}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </div>
    );
}