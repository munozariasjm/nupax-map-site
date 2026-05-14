import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import graphData from '../data/graph.json';

function useTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document === 'undefined') return 'dark';
    return document.documentElement.classList.contains('light') ? 'light' : 'dark';
  });
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.theme === 'light' || detail?.theme === 'dark') {
        setTheme(detail.theme);
      } else {
        setTheme(document.documentElement.classList.contains('light') ? 'light' : 'dark');
      }
    };
    window.addEventListener('themechange', onChange);
    // Also observe direct class changes (e.g. if another tab updates the theme).
    const mo = new MutationObserver(() => {
      setTheme(document.documentElement.classList.contains('light') ? 'light' : 'dark');
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      window.removeEventListener('themechange', onChange);
      mo.disconnect();
    };
  }, []);
  return theme;
}

type Node = {
  id: string;
  title: string;
  module: string;
  moduleLabel: string;
  color: string;
  degree: number;
  summary?: string;
  // populated by force sim
  x?: number;
  y?: number;
};

type Link = { source: string | Node; target: string | Node };

type Data = { nodes: Node[]; links: Link[] };

const MIN_R = 2.0;
const MAX_R = 7.0;

export default function Graph({
  variant = 'landing',
  highlight,
}: {
  variant?: 'landing' | 'full';
  highlight?: string;
}) {
  const fgRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 520 });
  const [hover, setHover] = useState<Node | null>(null);
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const [activeModules, setActiveModules] = useState<Set<string>>(
    () => new Set(['THEORYSM', 'NUCLEAR', 'DETECTORS', 'NEWPHYSICS', 'APPLICATIONS'])
  );

  const data = graphData as Data;
  const theme = useTheme();
  const palette = theme === 'light'
    ? {
        linkIdle: 'rgba(71, 85, 105, 0.25)',
        linkActive: 'rgba(15, 23, 42, 0.55)',
        linkDimmed: 'rgba(148, 163, 184, 0.15)',
        labelText: '#0f172a',
        labelDim: '#94a3b8',
        labelPill: 'rgba(255, 255, 255, 0.92)',
        nodeStroke: 'rgba(15, 23, 42, 0.25)',
        nodeStrokeFocus: '#0f172a',
      }
    : {
        linkIdle: 'rgba(148, 163, 184, 0.15)',
        linkActive: 'rgba(255, 255, 255, 0.45)',
        linkDimmed: 'rgba(148, 163, 184, 0.05)',
        labelText: '#e6e9ef',
        labelDim: '#6b7280',
        labelPill: 'rgba(10, 14, 20, 0.85)',
        nodeStroke: 'rgba(255, 255, 255, 0.18)',
        nodeStrokeFocus: '#ffffff',
      };

  // Compute node radii from degree
  const { maxDeg } = useMemo(() => {
    let m = 0;
    for (const n of data.nodes) m = Math.max(m, n.degree);
    return { maxDeg: m || 1 };
  }, [data]);

  function radius(n: Node) {
    const t = Math.sqrt(n.degree / maxDeg);
    return MIN_R + (MAX_R - MIN_R) * t;
  }

  // Filter by active modules
  const filtered = useMemo(() => {
    const nodes = data.nodes.filter((n) => activeModules.has(n.module));
    const allowed = new Set(nodes.map((n) => n.id));
    const links = data.links.filter((l) => {
      const s = typeof l.source === 'string' ? l.source : l.source.id;
      const t = typeof l.target === 'string' ? l.target : l.target.id;
      return allowed.has(s) && allowed.has(t);
    });
    return { nodes, links };
  }, [data, activeModules]);

  // Resize observer
  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setSize({ w: Math.max(320, width), h: Math.max(360, height) });
      }
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  // Auto-zoom to fit once data is laid out
  useEffect(() => {
    const id = setTimeout(() => {
      fgRef.current?.zoomToFit?.(400, 40);
    }, 600);
    return () => clearTimeout(id);
  }, [filtered.nodes.length, size.w, size.h]);

  // Force a redraw when the theme changes (canvas needs new colors).
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    // A very brief reheat triggers a render frame with the new palette.
    fg.d3ReheatSimulation?.();
  }, [theme]);

  // Highlight-related state
  const neighbors = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const l of data.links) {
      const s = typeof l.source === 'string' ? l.source : l.source.id;
      const t = typeof l.target === 'string' ? l.target : l.target.id;
      if (!map.has(s)) map.set(s, new Set());
      if (!map.has(t)) map.set(t, new Set());
      map.get(s)!.add(t);
      map.get(t)!.add(s);
    }
    return map;
  }, [data]);

  const focusId = hover?.id ?? highlight ?? null;
  const isDimmed = (n: Node) => {
    if (!focusId) return false;
    if (n.id === focusId) return false;
    return !neighbors.get(focusId)?.has(n.id);
  };

  const toggleModule = (m: string) => {
    setActiveModules((prev) => {
      const next = new Set(prev);
      if (next.has(m)) next.delete(m);
      else next.add(m);
      if (next.size === 0) return prev; // don't allow empty
      return next;
    });
  };

  const moduleColors: Record<string, { label: string; color: string }> = {
    THEORYSM: { label: 'Standard Model', color: '#60a5fa' },
    NUCLEAR: { label: 'Nuclear', color: '#fb923c' },
    DETECTORS: { label: 'Detectors', color: '#34d399' },
    NEWPHYSICS: { label: 'Beyond SM', color: '#a78bfa' },
    APPLICATIONS: { label: 'Applications', color: '#fbbf24' },
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden rounded-2xl border border-bg-border bg-bg-inset"
      onMouseMove={(e) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) setMouse({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      }}
    >
      <ForceGraph2D
        ref={fgRef}
        width={size.w}
        height={size.h}
        graphData={filtered}
        backgroundColor="rgba(0,0,0,0)"
        cooldownTicks={120}
        d3AlphaDecay={0.025}
        d3VelocityDecay={0.35}
        linkColor={(l: any) => {
          const s = typeof l.source === 'string' ? l.source : l.source.id;
          const t = typeof l.target === 'string' ? l.target : l.target.id;
          if (!focusId) return palette.linkIdle;
          if (s === focusId || t === focusId) return palette.linkActive;
          return palette.linkDimmed;
        }}
        linkWidth={(l: any) => {
          const s = typeof l.source === 'string' ? l.source : l.source.id;
          const t = typeof l.target === 'string' ? l.target : l.target.id;
          return focusId && (s === focusId || t === focusId) ? 1.2 : 0.6;
        }}
        nodeRelSize={1}
        nodeCanvasObject={(rawNode: any, ctx, globalScale) => {
          const n = rawNode as Node;
          const r = radius(n);
          const dim = isDimmed(n);
          const isFocus = n.id === focusId;

          // Glow halo for focused / hovered node
          if (isFocus) {
            const g = ctx.createRadialGradient(n.x!, n.y!, 0, n.x!, n.y!, r * 5);
            g.addColorStop(0, hexA(n.color, 0.5));
            g.addColorStop(1, hexA(n.color, 0));
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(n.x!, n.y!, r * 5, 0, Math.PI * 2);
            ctx.fill();
          }

          // Node body
          ctx.beginPath();
          ctx.arc(n.x!, n.y!, r, 0, Math.PI * 2);
          ctx.fillStyle = dim ? hexA(n.color, 0.18) : n.color;
          ctx.fill();
          ctx.lineWidth = isFocus ? 1.5 : 0.6;
          ctx.strokeStyle = isFocus ? palette.nodeStrokeFocus : palette.nodeStroke;
          ctx.stroke();

          // Label when zoomed in or focused
          const showLabel = isFocus || globalScale > 2.2 || r > 5.5;
          if (showLabel) {
            const label = n.title;
            const fontSize = Math.max(9, 12 / globalScale);
            ctx.font = `500 ${fontSize}px Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            const textY = n.y! + r + 3;
            const w = ctx.measureText(label).width + 6;
            ctx.fillStyle = palette.labelPill;
            ctx.fillRect(n.x! - w / 2, textY - 1, w, fontSize + 4);
            ctx.fillStyle = dim ? palette.labelDim : palette.labelText;
            ctx.fillText(label, n.x!, textY);
          }
        }}
        nodePointerAreaPaint={(rawNode: any, color, ctx) => {
          const n = rawNode as Node;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(n.x!, n.y!, radius(n) + 3, 0, Math.PI * 2);
          ctx.fill();
        }}
        onNodeHover={(node: any) => {
          setHover(node as Node | null);
          if (containerRef.current) {
            containerRef.current.style.cursor = node ? 'pointer' : 'default';
          }
        }}
        onNodeClick={(node: any) => {
          const n = node as Node;
          if (typeof window !== 'undefined') {
            window.location.href = `/notes/${n.id}`;
          }
        }}
      />

      {/* Legend */}
      <div className="pointer-events-auto absolute left-4 top-4 flex flex-col gap-1.5 rounded-xl border border-bg-border bg-bg-raised/85 p-2.5 backdrop-blur">
        {Object.entries(moduleColors).map(([key, m]) => {
          const on = activeModules.has(key);
          return (
            <button
              key={key}
              onClick={() => toggleModule(key)}
              className={`flex items-center gap-2 rounded px-2 py-1 text-left text-xs transition ${
                on ? 'text-ink' : 'text-ink-dim'
              } hover:bg-bg-raised`}
            >
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{
                  background: on ? m.color : 'transparent',
                  border: `1px solid ${m.color}`,
                  boxShadow: on ? `0 0 8px ${m.color}` : 'none',
                }}
              />
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Hover tooltip */}
      {hover && mouse && (
        <div
          className="pointer-events-none absolute z-10 max-w-[280px] rounded-lg border border-bg-border bg-bg-raised/95 px-3 py-2 text-xs shadow-xl backdrop-blur"
          style={{
            left: Math.min(size.w - 290, mouse.x + 12),
            top: Math.min(size.h - 80, mouse.y + 12),
          }}
        >
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: hover.color, boxShadow: `0 0 8px ${hover.color}` }}
            />
            <span className="text-[10px] uppercase tracking-wider text-ink-dim">
              {hover.moduleLabel}
            </span>
          </div>
          <div className="mt-0.5 font-medium text-ink">{hover.title}</div>
          {hover.summary && (
            <div className="mt-1 line-clamp-3 text-ink-muted">{hover.summary}</div>
          )}
          <div className="mt-1 text-[10px] text-ink-dim">{hover.degree} links · click to open</div>
        </div>
      )}

      {/* Hint */}
      {variant === 'landing' && (
        <div className="pointer-events-none absolute bottom-3 right-4 text-[10px] uppercase tracking-[0.2em] text-ink-dim">
          drag · scroll to zoom · click a node
        </div>
      )}
    </div>
  );
}

function hexA(hex: string, alpha: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return hex;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
