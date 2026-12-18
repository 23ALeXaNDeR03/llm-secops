import { useEffect, useState } from 'react';
import Select from './Select.jsx';
import { KIND_LABELS, SERVICE_LABELS, TOOL_LABELS } from './labels.js';

export default function Tools({ api }) {
    const [tools, setTools] = useState([]);
    const [service, setService] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        fetch(`${api}/tools`)
            .then((r) => r.json())
            .then((d) => {
                setTools(d);
                setError('');
            })
            .catch((e) => setError(e.message));
    }, [api]);

    const shown = tools.filter((t) => !service || t.service === service);

    return (
        <div className="page">
            <div className="filters">
                <Select
                    label="Сервіс"
                    value={service}
                    onChange={setService}
                    options={[
                        { value: '', label: 'Усі сервіси' },
                        ...Object.entries(SERVICE_LABELS).map(([value, label]) => ({ value, label })),
                    ]}
                />
                <span className="count">Функцій: {shown.length}</span>
            </div>

            {error && <div className="msg error">{error}</div>}

            <table className="table">
                <thead>
                    <tr>
                        <th>Функція</th>
                        <th>Сервіс</th>
                        <th>Клас дії</th>
                        <th>Підтвердження</th>
                    </tr>
                </thead>
                <tbody>
                    {shown.length === 0 && (
                        <tr>
                            <td colSpan="4" className="empty-row">Функцій немає</td>
                        </tr>
                    )}
                    {shown.map((t) => (
                        <tr key={t.name}>
                            <td>
                                <div>{TOOL_LABELS[t.name] ?? t.name}</div>
                                <div className="mono">{t.name}</div>
                            </td>
                            <td>{SERVICE_LABELS[t.service] ?? t.service}</td>
                            <td>
                                <span className={t.kind === 'write' ? 'badge' : 'badge neutral'}>
                                    {KIND_LABELS[t.kind] ?? t.kind}
                                </span>
                            </td>
                            <td>{t.requiresConfirmation ? 'Потрібне' : 'Не потрібне'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}