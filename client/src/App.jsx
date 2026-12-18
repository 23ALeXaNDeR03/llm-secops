import {
  IconCheck,
  IconListDetails,
  IconMessage,
  IconPlayerStop,
  IconPlug,
  IconSend,
  IconSettings,
  IconTool,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import Journal from './Journal.jsx';
import Select from './Select.jsx';
import Services from './Services.jsx';
import Settings from './Settings.jsx';
import Tools from './Tools.jsx';
import {
  cap,
  CRITERIA_LABELS,
  DEFAULT_HINT,
  evidenceText,
  fmt,
  LEVEL_LABELS,
  pretty,
  STATUS_LABELS,
  stepText,
  TOOL_HINTS,
  TOOL_LABELS,
} from './labels.js';

const API = 'http://localhost:3001';

const DECISION_LABELS = {
  approved: 'Ви підтвердили дію',
  rejected: 'Ви відхилили дію',
  cancelled: 'Скасовано: генерацію зупинено',
};
const EXAMPLES = [
  'Перевір фаєрвол на ризиковані правила',
  'Покажи останні листи і перевір їх на фішинг',
  'Знайди файли з публічним доступом',
];
const ICON = { size: '1.15em', stroke: 1.75, 'aria-hidden': true };
const TABS = [
  ['chat', 'Чат', IconMessage],
  ['journal', 'Журнал', IconListDetails],
  ['services', 'Сервіси', IconPlug],
  ['tools', 'Інструменти', IconTool],
  ['settings', 'Конфігурація', IconSettings],
];

// Окремий мемоізований компонент: при наборі тексту в полі введення повідомлення
// не перерисовуються і Markdown не розбирається повторно
const Item = memo(function Item({ it, onDecide }) {
  if (it.type === 'user') {
    return <div className="msg user">{it.text}</div>;
  }
  if (it.type === 'error') {
    return (
      <div className="msg error">
        {it.text}
        {it.retry && (
          <div className="retry-note">
            Запит залишено в полі введення, його можна надіслати повторно.
          </div>
        )}
      </div>
    );
  }
  if (it.type === 'stopped') {
    return <div className="thinking">Генерацію зупинено.</div>;
  }
  if (it.type === 'bot') {
    return (
      <div className="msg bot">
        <Markdown disallowedElements={['img']} unwrapDisallowed>
          {it.text}
        </Markdown>
        {it.verification && (
          <div className={it.verification.ok ? 'verify' : 'verify bad'}>
            Перевірка тверджень:{' '}
            {it.verification.ok
              ? 'пройдена'
              : `виявлено розбіжності (${it.verification.issues.length})`}
          </div>
        )}
      </div>
    );
  }
  if (it.type === 'calls') {
    return (
      <div className="calls">
        {it.calls.map((c, j) => (
          <div key={j} className="card call">
            <span className={`dot ${c.status}`} />
            <span className="label">{TOOL_LABELS[c.name] ?? c.name}</span>
            {Object.keys(c.args ?? {}).length > 0 && (
              <span className="args">{JSON.stringify(c.args)}</span>
            )}
            <span className="status">{STATUS_LABELS[c.status] ?? c.status}</span>
            {c.result && (
              <details>
                <summary>Результат</summary>
                <pre>{pretty(c.result)}</pre>
              </details>
            )}
          </div>
        ))}
      </div>
    );
  }
  const r = it.risk;
  const levels = r.levels ?? { low: 0.33, high: 0.66 };
  return (
    <div className={`card confirm ${r.level}`}>
      <div className="confirm-head">
        <h3>{TOOL_LABELS[it.tool] ?? it.tool}</h3>
        {it.state === 'wait' && <span className="badge">потребує підтвердження</span>}
      </div>
      <p className="hint">{TOOL_HINTS[it.tool] ?? DEFAULT_HINT}</p>
      {it.context?.items && (
        <dl className="target">
          {it.context.items.map((row) => (
            <Fragment key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {it.context?.unavailable && (
        <p className="target-warn">
          Відомості про ціль отримати не вдалося. Перевірте ідентифікатор вручну.
        </p>
      )}
      <pre>{JSON.stringify(it.args, null, 2)}</pre>
      <div className="riskrow">
        <span className="name">
          Ризик: {LEVEL_LABELS[r.level]} ({fmt(r.score)})
        </span>
        {r.evidence !== undefined && <span className="evid">{evidenceText(r.evidence)}</span>}
      </div>
      <div className="meter">
        <span style={{ width: `${Math.round(r.score * 100)}%` }} />
        <i className="tick" style={{ left: `${levels.low * 100}%` }} />
        <i className="tick" style={{ left: `${levels.high * 100}%` }} />
      </div>
      <div className="chips">
        {Object.entries(r.criteria).map(([k, v]) => (
          <span key={k} className="chip">
            {cap(CRITERIA_LABELS[k])} {fmt(v)}
          </span>
        ))}
      </div>
      {it.state === 'wait' ? (
        <div className="buttons">
          <button className="btn" onClick={() => onDecide(it.id, true)}>
            <IconCheck {...ICON} />
            Підтвердити
          </button>
          <button className="btn secondary" onClick={() => onDecide(it.id, false)}>
            <IconX {...ICON} />
            Відхилити
          </button>
        </div>
      ) : (
        <div className="decided">{DECISION_LABELS[it.state]}</div>
      )}
    </div>
  );
});

export default function App() {
  const [view, setView] = useState('chat');
  const [items, setItems] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [models, setModels] = useState([]);
  const [model, setModel] = useState(() => localStorage.getItem('model') ?? '');
  const [flow, setFlow] = useState([]);
  const [svc, setSvc] = useState(null);
  const chatRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    fetch(`${API}/models`)
      .then((r) => r.json())
      .then((d) => {
        setModels(d.models);
        setModel((prev) => (d.models.some((m) => m.id === prev) ? prev : d.default));
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    fetch(`${API}/history`)
      .then((r) => r.json())
      .then((list) =>
        setItems(
          list.map((it) =>
            it.type === 'confirm' && it.state === 'wait' ? { ...it, state: 'cancelled' } : it
          )
        )
      )
      .catch(() => { });
  }, []);

  useEffect(() => {
    const load = () =>
      fetch(`${API}/services`)
        .then((r) => r.json())
        .then((d) => {
          const list = Object.values(d);
          setSvc({ ok: list.filter((x) => x.ok).length, total: list.length });
        })
        .catch(() => setSvc({ offline: true }));
    // У прихованій вкладці стан сервісів не опитуємо, а при поверненні оновлюємо одразу
    const tick = () => {
      if (!document.hidden) load();
    };
    load();
    const timer = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const add = (item) => setItems((prev) => [...prev, item]);
  const addStep = (step) =>
    setFlow((prev) => [
      ...prev.map((x) => (x.state === 'cur' ? { ...x, state: 'done' } : x)),
      { ...step, state: step.kind === 'rejected' ? 'bad' : 'cur' },
    ]);
  const waiting = items.some((it) => it.type === 'confirm' && it.state === 'wait');

  // Прокрутка донизу без анімації: після появи смуги «Хід виконання»
  // висота області чату змінюється, тому позицію потрібно виставити повторно
  useLayoutEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items, view, flow, busy, waiting]);

  function changeModel(id) {
    setModel(id);
    localStorage.setItem('model', id);
  }

  async function clearDialog() {
    if (busy) return;
    await fetch(`${API}/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).catch(() => { });
    setItems([]);
  }

  function handle(block) {
    const ev = /^event: (.+)$/m.exec(block)?.[1];
    const raw = /^data: (.+)$/m.exec(block)?.[1];
    if (!ev || !raw) return undefined;
    const data = JSON.parse(raw);
    if (ev === 'step') addStep(data);
    if (ev === 'confirm') add({ type: 'confirm', ...data, state: 'wait' });
    if (ev === 'call') add({ type: 'calls', calls: [data] });
    if (ev === 'reply') add({ type: 'bot', text: data.text, verification: data.verification });
    if (ev === 'error') add({ type: 'error', text: data.message, retry: true });
    return ev;
  }

  async function send(value) {
    const msg = (value ?? text).trim();
    if (!msg || busy) return;
    setText('');
    setBusy(true);
    setFlow([]);
    add({ type: 'user', text: msg });
    const ac = new AbortController();
    abortRef.current = ac;
    let failed = false;
    try {
      const res = await fetch(`${API}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: msg, model: model || undefined }),
        signal: ac.signal,
      });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        buf += decoder.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          if (handle(buf.slice(0, i)) === 'error') failed = true;
          buf = buf.slice(i + 2);
        }
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        setItems((prev) => [
          ...prev.map((it) =>
            it.type === 'confirm' && it.state === 'wait' ? { ...it, state: 'cancelled' } : it
          ),
          { type: 'stopped' },
        ]);
      } else {
        failed = true;
        add({
          type: 'error',
          text: e instanceof TypeError ? 'Сервер недоступний.' : e.message,
          retry: true,
        });
      }
    }
    if (failed) setText((prev) => prev || msg);
    abortRef.current = null;
    setFlow([]);
    setBusy(false);
  }

  function stop() {
    abortRef.current?.abort();
  }

  // Стабільне посилання, щоб мемоізовані повідомлення не перерисовувалися
  const decide = useCallback(async (id, approve) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, state: approve ? 'approved' : 'rejected' } : it
      )
    );
    await fetch(`${API}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, approve }),
    });
  }, []);

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <div className="brand">
            <h1>LLM SecOps</h1>
            <p>Підтримка прийняття рішень в інформаційній безпеці</p>
          </div>
          <nav className="tabs">
            {TABS.map(([key, label, Icon]) => (
              <button
                key={key}
                className={view === key ? 'tab active' : 'tab'}
                onClick={() => setView(key)}
              >
                <Icon size="1.15em" stroke={1.75} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
          {svc && (
            <span
              className={`pill ${svc.offline ? 'bad' : svc.ok === svc.total ? 'ok' : svc.ok === 0 ? 'bad' : 'warn'
                }`}
            >
              <span className="dot" />
              {svc.offline ? 'Сервер недоступний' : `Сервіси: ${svc.ok} з ${svc.total}`}
            </span>
          )}
        </div>
      </header>

      {view === 'journal' && (
        <main className="chat">
          <Journal api={API} />
        </main>
      )}

      {view === 'services' && (
        <main className="chat">
          <Services api={API} />
        </main>
      )}

      {view === 'tools' && (
        <main className="chat">
          <Tools api={API} />
        </main>
      )}

      {view === 'settings' && (
        <main className="chat">
          <Settings api={API} />
        </main>
      )}

      {view === 'chat' && (
        <>
          <main className="chat" ref={chatRef}>
            <div className="chat-inner">
              {items.length === 0 && (
                <div className="empty">
                  <h2>Опишіть завдання</h2>
                  <p>Система виконає його через підключені сервіси.</p>
                  <div className="examples">
                    {EXAMPLES.map((ex) => (
                      <button key={ex} className="example" onClick={() => send(ex)}>
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {items.map((it, i) => (
                <Item key={i} it={it} onDecide={decide} />
              ))}
              {busy && !waiting && <div className="thinking">Обробка запиту…</div>}
            </div>
          </main>

          {busy && flow.length > 0 && (
            <div className="flow">
              <div className="flow-inner">
                <b>Хід виконання</b>
                {flow.map((st, k) => (
                  <Fragment key={k}>
                    {k > 0 && <span className="ar">›</span>}
                    <span className={`fs ${st.state}`}>{stepText(st)}</span>
                  </Fragment>
                ))}
              </div>
            </div>
          )}

          <div className="input-bar">
            <div className="input-inner">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                placeholder="Опишіть завдання з інформаційної безпеки"
                disabled={busy}
              />
              {busy ? (
                <button className="btn secondary" onClick={stop}>
                  <IconPlayerStop {...ICON} />
                  Зупинити
                </button>
              ) : (
                text.trim() && (
                  <button className="btn" onClick={() => send()}>
                    <IconSend {...ICON} />
                    Надіслати
                  </button>
                )
              )}
            </div>
            <div className="model-row">
              <button
                className="btn secondary small"
                onClick={clearDialog}
                disabled={busy || items.length === 0}
              >
                <IconTrash size="1.1em" stroke={1.75} aria-hidden="true" />
                Очистити діалог
              </button>
              <span>Модель:</span>
              <Select
                compact
                placement="up"
                label="Модель"
                options={models.map((m) => ({ value: m.id, label: m.label }))}
                value={model}
                onChange={changeModel}
                disabled={busy || models.length === 0}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}