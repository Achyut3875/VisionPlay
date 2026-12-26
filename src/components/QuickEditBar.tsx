import React from 'react';
import { Circle, Eraser, Flame, Flag, MapPin, Square } from 'lucide-react';
import type { QuickEditTool } from '../engine/types';

interface QuickEditBarProps {
  tool: QuickEditTool;
  onSelectTool: (tool: QuickEditTool) => void;
  onDone: () => void;
}

const TOOLS: { id: QuickEditTool; label: string; color: string; icon: React.ReactNode }[] = [
  { id: 'platform', label: 'Platform', color: 'text-slate-200', icon: <Square className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'hazard', label: 'Hazard', color: 'text-rose-400', icon: <Flame className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'coin', label: 'Coin', color: 'text-yellow-300', icon: <Circle className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'spawn', label: 'Spawn', color: 'text-sky-400', icon: <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'goal', label: 'Goal', color: 'text-emerald-400', icon: <Flag className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'erase', label: 'Delete', color: 'text-amber-300', icon: <Eraser className="h-3.5 w-3.5" aria-hidden="true" /> },
];

export const QuickEditBar: React.FC<QuickEditBarProps> = ({
  tool,
  onSelectTool,
  onDone,
}) => {
  return (
    <div
      role="toolbar"
      aria-label="Quick edit level tools"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-slate-900/95 px-3 py-2 text-xs shadow-lg backdrop-blur"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 font-bold text-sky-300">Quick Edit:</span>
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelectTool(t.id)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              tool === t.id
                ? 'bg-sky-500 text-slate-950'
                : `border border-slate-700 bg-slate-800/80 ${t.color} hover:bg-slate-700`
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <span className="hidden text-[11px] text-slate-400 md:inline">
          Drag to draw boxes · Right-click to delete
        </span>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg bg-emerald-500 px-3 py-1 font-bold text-slate-950 transition hover:bg-emerald-400"
        >
          Play
        </button>
      </div>
    </div>
  );
};
