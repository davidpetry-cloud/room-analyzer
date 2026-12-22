import { useEffect, useRef, type ReactNode } from 'react';

/** Closes on Escape, on a press elsewhere, and when focus leaves. `children` gets a function that closes it after a choice. */
export function Menu({ name, children }: { name: string; children: (done: () => void) => ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  const close = () => { box.current!.open = false; };
  const done = () => {
    close();
    box.current!.querySelector('summary')!.focus();
  };
  useEffect(() => {
    const elsewhere = (e: Event) => { if (!box.current!.contains(e.target as Node)) close(); };
    document.addEventListener('pointerdown', elsewhere);
    document.addEventListener('focusin', elsewhere);
    return () => {
      document.removeEventListener('pointerdown', elsewhere);
      document.removeEventListener('focusin', elsewhere);
    };
  }, []);
  return (
    <details className="menu" ref={box} onKeyDown={(e) => { if (e.key === 'Escape' && box.current!.open) done(); }}>
      <summary><span>{name}</span></summary>
      <div className="menu-items">{children(done)}</div>
    </details>
  );
}
