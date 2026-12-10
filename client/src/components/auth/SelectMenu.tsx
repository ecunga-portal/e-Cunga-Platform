import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import styles from './SelectMenu.module.css';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectMenuProps {
  id: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** Id of the visible label. */
  labelledBy: string;
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden fill="none">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Styled single-select dropdown (ARIA "select-only combobox"): click or Enter/Space/arrows to open,
 * arrows/Home/End to move, Enter to pick, Escape to close, type letters to jump.
 */
export default function SelectMenu({ id, value, options, onChange, labelledBy }: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-opt-${i}`;

  // Close when clicking anywhere else.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Keep the highlighted option in view.
  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function openAt(index: number) {
    setActive(index);
    setOpen(true);
  }

  function pick(index: number) {
    onChange(options[index].value);
    setOpen(false);
  }

  function jumpTo(char: string) {
    const now = Date.now();
    typed.current = { text: now - typed.current.at > 600 ? char : typed.current.text + char, at: now };
    const start = open ? active : selectedIndex;
    const query = typed.current.text.toLowerCase();
    const order = [...options.slice(start + 1), ...options.slice(0, start + 1)];
    const match = order.find((o) => o.label.toLowerCase().startsWith(query)) ?? order.find((o) => o.label.toLowerCase().startsWith(char.toLowerCase()));
    if (!match) return;
    const index = options.indexOf(match);
    if (open) setActive(index);
    else onChange(match.value);
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const last = options.length - 1;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openAt(selectedIndex);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        jumpTo(e.key);
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActive((i) => Math.min(last, i + 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        break;
      case 'Home':
        e.preventDefault();
        setActive(0);
        break;
      case 'End':
        e.preventDefault();
        setActive(last);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        pick(active);
        break;
      case 'Escape':
        e.preventDefault();
        setOpen(false);
        break;
      case 'Tab':
        pick(active);
        break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) jumpTo(e.key);
    }
  }

  return (
    <div ref={rootRef} className={styles.root}>
      <button
        id={id}
        type="button"
        role="combobox"
        className={styles.trigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={`${labelledBy} ${id}`}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => (open ? setOpen(false) : openAt(selectedIndex))}
        onKeyDown={onKeyDown}
      >
        <span className={styles.value}>{options[selectedIndex]?.label}</span>
        <span className={styles.chevron} aria-hidden />
      </button>

      {open ? (
        <ul ref={listRef} id={listId} role="listbox" aria-labelledby={labelledBy} className={styles.list}>
          {options.map((o, i) => (
            <li
              key={o.value}
              id={optionId(i)}
              role="option"
              aria-selected={i === selectedIndex}
              data-active={i === active}
              className={styles.option}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()} // keep focus on the button
              onClick={() => pick(i)}
            >
              <span>{o.label}</span>
              {i === selectedIndex ? <Check /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
