"use client";

import { type ReactNode, useRef, useState } from "react";

interface Tip {
  value: string;
  label: string;
  x: number;
  y: number;
}

/**
 * One tooltip for a server-rendered chart. Any element inside with `data-tip-value` and
 * `data-tip-label` shows them on hover and on keyboard focus. Text is rendered by React, so labels
 * are never parsed as HTML. The tooltip only repeats what the chart's labels and table show.
 */
export function ChartTooltip({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  function show(target: EventTarget | null, point?: { x: number; y: number }) {
    const container = box.current;
    const mark =
      target instanceof Element
        ? target.closest<HTMLElement | SVGElement>("[data-tip-value]")
        : null;
    if (!container || !mark) {
      setTip(null);
      return;
    }
    const frame = container.getBoundingClientRect();
    const rect = mark.getBoundingClientRect();
    setTip({
      value: mark.dataset.tipValue ?? "",
      label: mark.dataset.tipLabel ?? "",
      x: (point?.x ?? rect.left + rect.width / 2) - frame.left,
      y: (point?.y ?? rect.top) - frame.top,
    });
  }

  return (
    <div
      ref={box}
      className="relative"
      onPointerMove={(event) => show(event.target, { x: event.clientX, y: event.clientY })}
      onPointerLeave={() => setTip(null)}
      onFocus={(event) => show(event.target)}
      onBlur={() => setTip(null)}
    >
      {children}
      {tip && (
        <div
          role="status"
          className="bg-popover text-popover-foreground shadow-popover pointer-events-none absolute z-10 w-max max-w-64 -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border px-3 py-2 text-[0.8125rem]"
          style={{ left: tip.x, top: tip.y }}
        >
          <p className="text-sm font-medium">{tip.value}</p>
          <p className="text-muted-foreground">{tip.label}</p>
        </div>
      )}
    </div>
  );
}
