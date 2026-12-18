import { IconLogin, IconRefresh } from '@tabler/icons-react';
import { useEffect, useState } from 'react';

const NAMES = {
    email: 'Пошта (Gmail)',
    storage: 'Сховище (Google Drive)',
    firewall: 'Фаєрвол (nftables)',
};

export default function Services({ api }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [checked, setChecked] = useState('');

    const load = () => {
        setLoading(true);
        fetch(`${api}/services`)
            .then((r) => r.json())
            .then((d) => {
                setData(d);
                setChecked(new Date().toLocaleTimeString('uk-UA'));
                setError('');
            })
            .catch((e) => setError(e.message))
            .finally(() => setLoading(false));
    };

    useEffect(() => {
        load();
    }, []);

    return (
        <div className="page">
            <div className="services-head">
                <h2>Стан підключення сервісів</h2>
            </div>

            {error && <div className="msg error">{error}</div>}

            <div className="svc-grid">
                {data &&
                    Object.keys(NAMES).map((key) => {
                        const s = data[key];
                        const google = key !== 'firewall';
                        return (
                            <div key={key} className={s.ok ? 'card svc ok' : 'card svc'}>
                                <h3>{NAMES[key]}</h3>
                                <div className="state">{s.ok ? 'Підключено' : 'Недоступно'}</div>
                                <dl>
                                    {s.account && (
                                        <>
                                            <dt>Акаунт</dt>
                                            <dd>{s.account}</dd>
                                        </>
                                    )}
                                    {s.scopes?.length > 0 && (
                                        <>
                                            <dt>Область доступу</dt>
                                            <dd>{s.scopes.join(', ')}</dd>
                                        </>
                                    )}
                                    {s.url && (
                                        <>
                                            <dt>Адреса REST-агента</dt>
                                            <dd>{s.url}</dd>
                                        </>
                                    )}
                                    {s.rules !== undefined && (
                                        <>
                                            <dt>Правил у таблиці</dt>
                                            <dd>{s.rules}</dd>
                                        </>
                                    )}
                                    {s.error && (
                                        <>
                                            <dt>Причина</dt>
                                            <dd>{s.error}</dd>
                                        </>
                                    )}
                                </dl>
                                <div className="actions">
                                    <button className="btn secondary" onClick={load} disabled={loading}>
                                        <IconRefresh
                                            size="1.15em"
                                            stroke={1.75}
                                            aria-hidden="true"
                                            className={loading ? 'spin' : undefined}
                                        />
                                        Перевірити стан
                                    </button>
                                    {google && (
                                        <a className="btn secondary" href={`${api}/auth/login`}>
                                            <IconLogin size="1.15em" stroke={1.75} aria-hidden="true" />
                                            {s.ok ? 'Увійти повторно' : 'Увійти через Google'}
                                        </a>
                                    )}
                                </div>
                                {checked && <div className="checked">Остання перевірка: {checked}</div>}
                            </div>
                        );
                    })}
            </div>
        </div>
    );
}