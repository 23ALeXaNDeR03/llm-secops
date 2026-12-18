import { IconRefresh } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import Select from './Select.jsx';
import {
    CRITERIA_LABELS,
    fmt,
    KIND_LABELS,
    LEVEL_LABELS,
    pretty,
    SERVICE_LABELS,
    STATUS_LABELS,
    TOOL_LABELS,
} from './labels.js';

const toOptions = (labels) =>
    Object.entries(labels).map(([value, label]) => ({ value, label }));

export default function Journal({ api }) {
    const [rows, setRows] = useState([]);
    const [service, setService] = useState('');
    const [kind, setKind] = useState('');
    const [status, setStatus] = useState('');
    const [open, setOpen] = useState(null);
    const [error, setError] = useState('');

    const load = () =>
        fetch(`${api}/journal`)
            .then((r) => r.json())
            .then((d) => {
                setRows(d);
                setError('');
            })
            .catch((e) => setError(e.message));

    useEffect(() => {
        load();
    }, []);

    const shown = rows.filter(
        (r) =>
            (!service || r.service === service) &&
            (!kind || r.kind === kind) &&
            (!status || r.status === status)
    );

    return (
        <div className="page">
            <div className="filters">
                <Select
                    label="Сервіс"
                    value={service}
                    onChange={setService}
                    options={[{ value: '', label: 'Усі сервіси' }, ...toOptions(SERVICE_LABELS)]}
                />
                <Select
                    label="Клас дії"
                    value={kind}
                    onChange={setKind}
                    options={[{ value: '', label: 'Усі класи дій' }, ...toOptions(KIND_LABELS)]}
                />
                <Select
                    label="Рішення"
                    value={status}
                    onChange={setStatus}
                    options={[{ value: '', label: 'Усі рішення' }, ...toOptions(STATUS_LABELS)]}
                />
                <button className="btn secondary" onClick={load}>
                    <IconRefresh size="1.15em" stroke={1.75} aria-hidden="true" />
                    Оновити
                </button>
            </div>

            {error && <div className="msg error">{error}</div>}

            <table className="table">
                <thead>
                    <tr>
                        <th>Час</th>
                        <th>Сервіс</th>
                        <th>Інструмент</th>
                        <th>Ризик</th>
                        <th>Рішення</th>
                        <th>Модель</th>
                    </tr>
                </thead>
                <tbody>
                    {shown.length === 0 && (
                        <tr>
                            <td colSpan="6" className="empty-row">Записів немає</td>
                        </tr>
                    )}
                    {shown.map((r, i) => (
                        <FragmentRow key={i} r={r} open={open === i} toggle={() => setOpen(open === i ? null : i)} />
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function FragmentRow({ r, open, toggle }) {
    return (
        <>
            <tr className="row" onClick={toggle}>
                <td>{new Date(r.time).toLocaleString('uk-UA')}</td>
                <td>{SERVICE_LABELS[r.service] ?? '—'}</td>
                <td>{TOOL_LABELS[r.tool] ?? r.tool}</td>
                <td>{r.risk ? `${LEVEL_LABELS[r.risk.level]} (${fmt(r.risk.score)})` : '—'}</td>
                <td>{STATUS_LABELS[r.status] ?? r.status}</td>
                <td>{r.model ?? '—'}</td>
            </tr>
            {open && (
                <tr className="detail">
                    <td colSpan="6">
                        <div>Параметри:</div>
                        <pre>{JSON.stringify(r.args, null, 2)}</pre>
                        {r.risk && (
                            <div>
                                Ризик {fmt(r.risk.score)}:{' '}
                                {Object.entries(r.risk.criteria)
                                    .map(([k, v]) => `${CRITERIA_LABELS[k]} ${fmt(v)}`)
                                    .join(' · ')}
                            </div>
                        )}
                        {r.reason && <div>Причина відхилення: {r.reason}</div>}
                        {r.result && (
                            <>
                                <div>Результат виклику:</div>
                                <pre>{pretty(r.result)}</pre>
                            </>
                        )}
                        <div>
                            Перевірка тверджень відповіді:{' '}
                            {r.verification
                                ? r.verification.ok
                                    ? 'пройдена'
                                    : `виявлено розбіжності: ${r.verification.issues.join('; ')}`
                                : 'немає даних (запит зупинено або запис старий)'}
                        </div>
                    </td>
                </tr>
            )}
        </>
    );
}