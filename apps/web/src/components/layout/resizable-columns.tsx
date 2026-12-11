"use client";

import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";

type ResizableColumnsProps = {
  storageKey: string;
  initial: number[];
  min?: number;
  children: ReactNode[];
  label: string;
};

/** Horizontal panes with keyboard-accessible drag handles. Stacks on small screens. */
export function ResizableColumns({
  storageKey,
  initial,
  min = 16,
  children,
  label,
}: ResizableColumnsProps) {
  const [widths, setWidths] = useState(initial);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ index: number; startX: number; start: number[] } | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem(storageKey);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as number[];
      if (parsed.length === initial.length && parsed.every((value) => value >= min)) {
        setWidths(parsed);
      }
    } catch {
      window.localStorage.removeItem(storageKey);
    }
  }, [initial.length, min, storageKey]);

  useEffect(() => {
    function move(event: PointerEvent) {
      const active = drag.current;
      const bounds = frame.current?.getBoundingClientRect();
      if (!active || !bounds || bounds.width <= 0) return;
      const delta = ((event.clientX - active.startX) / bounds.width) * 100;
      const next = [...active.start];
      const left = Math.max(
        min,
        Math.min(100 - min * (next.length - 1), next[active.index] + delta),
      );
      const consumed = left - next[active.index];
      next[active.index] = left;
      next[active.index + 1] = Math.max(min, next[active.index + 1] - consumed);
      const total = next.reduce((sum, value) => sum + value, 0);
      setWidths(next.map((value) => (value / total) * 100));
    }
    function stop() {
      drag.current = null;
      setWidths((current) => {
        window.localStorage.setItem(storageKey, JSON.stringify(current));
        return current;
      });
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
  }, [min, storageKey]);

  function startDrag(index: number, event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    drag.current = { index, startX: event.clientX, start: widths };
  }

  function nudge(index: number, amount: number) {
    setWidths((current) => {
      const next = [...current];
      const left = Math.max(min, Math.min(100 - min * (next.length - 1), next[index] + amount));
      const consumed = left - next[index];
      next[index] = left;
      next[index + 1] = Math.max(min, next[index + 1] - consumed);
      const total = next.reduce((sum, value) => sum + value, 0);
      const normalized = next.map((value) => (value / total) * 100);
      window.localStorage.setItem(storageKey, JSON.stringify(normalized));
      return normalized;
    });
  }

  return (
    <div ref={frame} aria-label={label} className="flex flex-col gap-4 xl:flex-row xl:items-start">
      {children.map((child, index) => (
        <div key={storageKey + index} className="flex min-w-0 xl:contents">
          <div
            className="min-w-0 flex-1"
            style={{ flexBasis: `${widths[index] ?? initial[index]}%` }}
          >
            {child}
          </div>
          {index < children.length - 1 ? (
            <button
              type="button"
              aria-label={`Resize ${label} panel ${index + 1}`}
              className="hidden h-auto w-2 shrink-0 cursor-col-resize self-stretch rounded bg-border xl:block"
              onPointerDown={(event) => startDrag(index, event)}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") nudge(index, -2);
                if (event.key === "ArrowRight") nudge(index, 2);
              }}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}
