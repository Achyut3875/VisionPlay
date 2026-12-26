import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crosshair, RotateCcw, RotateCw } from 'lucide-react';
import type { GameGenre, MultiTouchControlsState, PlayMode } from '../engine/types';

interface TouchControlsProps {
  visible: boolean;
  playMode: PlayMode;
  genre: GameGenre;
  isOnline: boolean;
  state: MultiTouchControlsState;
  onChange: (next: MultiTouchControlsState) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  visible,
  playMode,
  genre,
  isOnline,
  state,
  onChange,
}) => {
  if (!visible) return null;

  const setSlotKey = (
    slot: 'p1' | 'p2',
    key: 'left' | 'right' | 'jump' | 'shoot' | 'backward',
    pressed: boolean
  ) => {
    if (Boolean(state[slot][key]) === pressed) return;
    onChange({
      ...state,
      [slot]: {
        ...state[slot],
        [key]: pressed,
      },
    });
  };

  const makeHandlers = (
    slot: 'p1' | 'p2',
    key: 'left' | 'right' | 'jump' | 'shoot' | 'backward'
  ) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setSlotKey(slot, key, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      setSlotKey(slot, key, false);
    },
    onPointerCancel: () => setSlotKey(slot, key, false),
    onLostPointerCapture: () => setSlotKey(slot, key, false),
  });

  const singlePlayerPad = playMode === 'solo' || isOnline;
  const is360 = genre === 'arena360';
  const showShoot = genre === 'shooter' || is360 || playMode !== 'solo';

  return (
    <div
      aria-label="On-screen touch controls"
      className="safe-bottom mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/80 px-3 py-2 backdrop-blur"
    >
      {/* Left Cluster: Player 1 Movement / 360° Turn */}
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
          {singlePlayerPad ? (is360 ? 'Turn 360°' : 'Move') : 'P1 Blue'}
        </span>
        <button
          type="button"
          aria-label={is360 ? 'Turn left 360' : 'Move left'}
          {...makeHandlers('p1', 'left')}
          className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-white transition ${
            state.p1.left
              ? 'border-sky-300 bg-sky-500 text-slate-950 scale-95'
              : 'border-slate-700 bg-slate-800/90'
          }`}
        >
          {is360 ? (
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          aria-label={is360 ? 'Turn right 360' : 'Move right'}
          {...makeHandlers('p1', 'right')}
          className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-white transition ${
            state.p1.right
              ? 'border-sky-300 bg-sky-500 text-slate-950 scale-95'
              : 'border-slate-700 bg-slate-800/90'
          }`}
        >
          {is360 ? (
            <RotateCw className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
        {!singlePlayerPad && (
          <>
            <button
              type="button"
              aria-label={is360 ? 'Player 1 forward' : 'Player 1 jump'}
              {...makeHandlers('p1', 'jump')}
              className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-white transition ${
                state.p1.jump
                  ? 'border-sky-300 bg-sky-500 text-slate-950 scale-95'
                  : 'border-sky-500/40 bg-sky-500/15 text-sky-200'
              }`}
            >
              <ArrowUp className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Player 1 shoot"
              {...makeHandlers('p1', 'shoot')}
              className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-white transition ${
                state.p1.shoot
                  ? 'border-amber-300 bg-amber-400 text-slate-950 scale-95'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
              }`}
            >
              <Crosshair className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* Right Cluster: Solo/Online Actions OR Local P2 */}
      {singlePlayerPad ? (
        <div className="flex items-center gap-2">
          {showShoot && (
            <button
              type="button"
              aria-label="Fire blaster"
              {...makeHandlers('p1', 'shoot')}
              className={`touch-pad-btn flex h-12 min-w-[70px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                state.p1.shoot
                  ? 'border-amber-200 bg-amber-400 text-slate-950 scale-95'
                  : 'border-amber-500/50 bg-amber-500/20 text-amber-200'
              }`}
            >
              <Crosshair className="h-4 w-4" aria-hidden="true" />
              FIRE
            </button>
          )}
          {is360 && (
            <button
              type="button"
              aria-label="Move backward"
              {...makeHandlers('p1', 'backward')}
              className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-xs font-bold transition ${
                state.p1.backward
                  ? 'border-slate-300 bg-slate-400 text-slate-950 scale-95'
                  : 'border-slate-700 bg-slate-800/90 text-slate-200'
              }`}
            >
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            aria-label={is360 ? 'Move forward' : 'Jump'}
            {...makeHandlers('p1', 'jump')}
            className={`touch-pad-btn flex h-12 min-w-[74px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
              state.p1.jump
                ? 'border-sky-200 bg-sky-400 text-slate-950 scale-95'
                : 'border-sky-500/50 bg-sky-500/20 text-sky-200'
            }`}
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
            {is360 ? 'FWD' : 'JUMP'}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
            P2 Red
          </span>
          <button
            type="button"
            aria-label="Player 2 left"
            {...makeHandlers('p2', 'left')}
            className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-white transition ${
              state.p2.left
                ? 'border-rose-300 bg-rose-500 text-slate-950 scale-95'
                : 'border-slate-700 bg-slate-800/90'
            }`}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Player 2 right"
            {...makeHandlers('p2', 'right')}
            className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-white transition ${
              state.p2.right
                ? 'border-rose-300 bg-rose-500 text-slate-950 scale-95'
                : 'border-slate-700 bg-slate-800/90'
            }`}
          >
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={is360 ? 'Player 2 forward' : 'Player 2 jump'}
            {...makeHandlers('p2', 'jump')}
            className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-white transition ${
              state.p2.jump
                ? 'border-rose-300 bg-rose-500 text-slate-950 scale-95'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
            }`}
          >
            <ArrowUp className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Player 2 shoot"
            {...makeHandlers('p2', 'shoot')}
            className={`touch-pad-btn flex h-12 w-12 items-center justify-center rounded-xl border text-white transition ${
              state.p2.shoot
                ? 'border-amber-300 bg-amber-400 text-slate-950 scale-95'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
            }`}
          >
            <Crosshair className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};
