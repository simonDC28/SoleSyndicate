import { useEffect, useRef, useState } from 'react';

// Dropdown for "Sort by" that we can style (a native <select> list cannot be).
export default function SortMenu({ value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const current = options.find((o) => o.value === value) || options[0];

  // When the menu opens, move focus to the first option.
  useEffect(() => {
    if (open) rootRef.current.querySelector('[role="menuitem"]')?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current.focus();
  };

  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    const items = [...rootRef.current.querySelectorAll('[role="menuitem"]')];
    const index = items.indexOf(document.activeElement);
    const next = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1
    }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      items[next].focus();
    }
  };

  return (
    <div
      className="sort-menu"
      ref={rootRef}
      onKeyDown={handleKeyDown}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={buttonRef}
        className="sort-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Sort products: ${current.label}`}
        onClick={() => setOpen((o) => !o)}
      >
        {current.label}
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9h12l-6 7z" />
        </svg>
      </button>

      {open && (
        <div className="sort-list" role="menu">
          {/* The current choice is already on the button, so leave it out of the list. */}
          {options.filter((o) => o.value !== current.value).map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="sort-option"
              // Safari does not focus buttons on click, which would close the menu early.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(o.value);
                close();
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}