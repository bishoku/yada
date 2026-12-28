import { useUiCopy } from '../../i18n/useUiCopy';
import { useState, useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { Maximize2, Minimize2, Minus, Sparkles, Trash2 } from 'lucide-react';
type Rect = { x: number; y: number; width: number; height: number };
const storageKey = 'yada.chat.rect';
export function constrain(rect: Rect, w: number, h: number) {
  const width = Math.min(Math.max(rect.width, 320), w);
  const height = Math.min(Math.max(rect.height, 340), h);
  return {
    width,
    height,
    x: Math.max(0, Math.min(w - width, rect.x)),
    y: Math.max(0, Math.min(h - height, rect.y)),
  };
}
function initial() {
  const w = window.innerWidth,
    h = window.innerHeight;
  try {
    const r = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (r && [r.x, r.y, r.width, r.height].every(Number.isFinite)) return constrain(r, w, h);
  } catch {}
  return constrain({ width: 410, height: 580, x: w - 434, y: h - 608 }, w, h);
}
export function FloatingPanel({
  children,
  tr,
  close,
  clear,
}: {
  children: ReactNode;
  tr: boolean;
  close: () => void;
  clear: () => void;
}) {
  const copy = useUiCopy();
  const [rect, setRect] = useState(initial),
    [large, setLarge] = useState(false);
  const drag = useRef<{ x: number; y: number; rect: Rect; side: string } | null>(null);
  useEffect(() => {
    const resize = () => setRect((r) => constrain(r, innerWidth, innerHeight));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const start = (e: PointerEvent, side: string) => {
    if (large || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, rect, side };
  };
  const move = (e: PointerEvent) => {
    const origin = drag.current;
    if (!origin) return;
    const { side, rect: r } = origin,
      dx = e.clientX - origin.x,
      dy = e.clientY - origin.y;
    const width = Math.max(320, r.width + (side.includes('e') ? dx : side.includes('w') ? -dx : 0));
    const height = Math.max(340, r.height + (side.includes('s') ? dy : side.includes('n') ? -dy : 0));
    setRect(
      constrain(
        {
          width,
          height,
          x: r.x + (!side ? dx : side.includes('w') ? r.width - width : 0),
          y: r.y + (!side ? dy : side.includes('n') ? r.height - height : 0),
        },
        innerWidth,
        innerHeight,
      ),
    );
  };
  const end = () => {
    if (drag.current) {
      drag.current = null;
      try {
        localStorage.setItem(storageKey, JSON.stringify(rect));
      } catch {}
    }
  };
  return (
    <aside
      aria-label={copy.yADAAIAssistant}
      style={large ? { inset: 0 } : { left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') close();
      }}
      className="fixed z-50 flex flex-col rounded-2xl bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-100 shadow-2xl border border-slate-300 dark:border-slate-700 text-xs"
    >
      <div className="flex items-center px-3 border-b border-slate-200 dark:border-slate-700">
        <div
          className="flex flex-1 items-center gap-2 touch-none select-none cursor-move py-3 font-semibold"
          onPointerDown={(e) => start(e, '')}
        >
          <Sparkles size={17} className="text-indigo-500" />
          {copy.yADAAIAssistant}
        </div>
        <button className="p-2" title={tr ? 'Sohbeti temizle' : 'Clear chat'} onClick={clear}>
          <Trash2 size={15} />
        </button>
        <button
          className="p-2"
          title={tr ? 'Boyutu değiştir' : 'Toggle size'}
          onClick={() => setLarge(!large)}
        >
          {large ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button className="p-2" title={tr ? 'Küçült' : 'Minimize'} onClick={close}>
          <Minus size={16} />
        </button>
      </div>
      {children}
      {!large &&
        ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((side) => (
          <div
            key={side}
            className="absolute touch-none"
            onPointerDown={(e) => start(e, side)}
            style={{
              cursor: side + '-resize',
              top: side.includes('n') ? -3 : side.includes('s') ? 'auto' : 8,
              bottom: side.includes('s') ? -3 : side.includes('n') ? 'auto' : 8,
              left: side.includes('w') ? -3 : side.includes('e') ? 'auto' : 8,
              right: side.includes('e') ? -3 : side.includes('w') ? 'auto' : 8,
              width: /[we]/.test(side) ? (side.length === 2 ? 12 : 7) : undefined,
              height: /[ns]/.test(side) ? (side.length === 2 ? 12 : 7) : undefined,
            }}
          />
        ))}
    </aside>
  );
}
