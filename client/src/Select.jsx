import { IconCheck, IconChevronDown } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';

export default function Select({
    options,
    value,
    onChange,
    disabled = false,
    placement = 'down',
    compact = false,
    label,
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    const current = options.find((o) => o.value === value);

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
            if (!ref.current?.contains(e.target)) setOpen(false);
        };
        const onKey = (e) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        const selected = ref.current?.querySelector('[aria-selected="true"]');
        (selected ?? ref.current?.querySelector('.select-item'))?.focus();
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    useEffect(() => {
        if (disabled) setOpen(false);
    }, [disabled]);

    function pick(v) {
        onChange(v);
        setOpen(false);
    }

    function onMenuKey(e) {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const items = [...ref.current.querySelectorAll('.select-item')];
        const i = items.indexOf(document.activeElement);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        items[(i + step + items.length) % items.length]?.focus();
    }

    return (
        <div className={`select${compact ? ' compact' : ''}`} ref={ref}>
            <button
                type="button"
                className="select-btn"
                onClick={() => setOpen((o) => !o)}
                disabled={disabled}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-label={label}
            >
                <span>{current?.label ?? '—'}</span>
                <IconChevronDown size="1em" stroke={2} aria-hidden="true" className="select-arrow" />
            </button>
            {open && (
                <div className={`select-menu ${placement}`} role="listbox" onKeyDown={onMenuKey}>
                    {options.map((o) => (
                        <button
                            key={o.value}
                            type="button"
                            role="option"
                            aria-selected={o.value === value}
                            className="select-item"
                            onClick={() => pick(o.value)}
                        >
                            <span>{o.label}</span>
                            <span className="select-check">
                                {o.value === value && <IconCheck size="1em" stroke={2.25} aria-hidden="true" />}
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}