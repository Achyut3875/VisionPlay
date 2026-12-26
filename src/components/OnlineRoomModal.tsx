import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  LogOut,
  Plus,
  Server,
  Users,
  X,
} from 'lucide-react';
import type { OnlineRoomInfo } from '../engine/types';

interface OnlineRoomModalProps {
  open: boolean;
  initialJoinCode?: string;
  wsUrl: string;
  connectionStatus: 'disconnected' | 'connecting' | 'connected';
  activeRoom: OnlineRoomInfo | null;
  errorMsg: string | null;
  onClose: () => void;
  onCreateRoom: (params: { name: string; playMode: '1v1' | '2v2'; wsUrl: string }) => void;
  onJoinRoom: (params: { code: string; name: string; wsUrl: string }) => void;
  onLeaveRoom: () => void;
}

export const OnlineRoomModal: React.FC<OnlineRoomModalProps> = ({
  open,
  initialJoinCode = '',
  wsUrl,
  connectionStatus,
  activeRoom,
  errorMsg,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [playerName, setPlayerName] = useState('Player');
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [customWsUrl, setCustomWsUrl] = useState(wsUrl);
  const [showServerCfg, setShowServerCfg] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode.toUpperCase());
    }
  }, [initialJoinCode]);

  useEffect(() => {
    setCustomWsUrl(wsUrl);
  }, [wsUrl]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  const inviteUrl = activeRoom
    ? `${window.location.origin}${window.location.pathname}?room=${activeRoom.code}`
    : '';

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const busy = connectionStatus === 'connecting';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="online-room-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
      className="w-full max-w-md overflow-hidden"
    >
      <div className="flex flex-col gap-4 p-5">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/40">
              <Globe className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h1 id="online-room-dialog-title" className="text-base font-bold text-white">
                Online Multiplayer Room
              </h1>
              <p className="text-xs text-slate-400">
                Play 2D Arcade or Shooter 1v1 &amp; 2v2 across separate devices.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close online room dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {activeRoom ? (
          <div className="flex flex-col gap-3">
            {/* Room Code & Invite Link */}
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                Live {activeRoom.playMode.toUpperCase()} Room Code
              </p>
              <div className="mt-1 font-mono text-3xl font-extrabold tracking-[0.25em] text-white">
                {activeRoom.code}
              </div>
              <div className="mt-2.5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copied ? 'Invite Link Copied!' : 'Copy Invite Link'}
                </button>
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
                >
                  Back to Arena
                </button>
              </div>
            </div>

            {/* Connected Roster */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">
                  Players ({activeRoom.roster.length}/{activeRoom.playMode === '2v2' ? 4 : 2})
                </span>
                <span className="text-[11px] text-slate-400">
                  {activeRoom.isHost
                    ? 'You are Host (sketches sync to all)'
                    : 'Synced to Host arena'}
                </span>
              </div>
              <ul className="space-y-1.5">
                {activeRoom.roster.map((m) => (
                  <li
                    key={m.clientId}
                    className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs"
                  >
                    <span className="flex items-center gap-2 font-semibold text-white">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          m.team === 'blue' ? 'bg-sky-400' : 'bg-rose-400'
                        }`}
                      />
                      {m.name}
                      {m.isHost && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          HOST
                        </span>
                      )}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        m.team === 'blue' ? 'text-sky-300' : 'text-rose-300'
                      }`}
                    >
                      {m.slot.toUpperCase()} · {m.team.toUpperCase()}
                    </span>
                  </li>
                ))}
              </ul>
              {activeRoom.playMode === '2v2' && activeRoom.roster.length < 4 && (
                <p className="mt-2 text-[11px] text-slate-400">
                  Open slots in 2v2 are filled automatically by AI teammates until friends join!
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Leave Online Room
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <label htmlFor="vp-player-name" className="block text-xs font-semibold text-slate-300">
                Your Name
              </label>
              <input
                id="vp-player-name"
                type="text"
                maxLength={18}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Player"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
              />
            </div>

            {/* Host new room */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="mb-2 text-xs font-semibold text-slate-200">Host a New Room</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onCreateRoom({ name: playerName, playMode: '1v1', wsUrl: customWsUrl })
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Host 1v1
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onCreateRoom({ name: playerName, playMode: '2v2', wsUrl: customWsUrl })
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-bold text-white transition hover:bg-indigo-400 disabled:opacity-50"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  Host 2v2
                </button>
              </div>
            </div>

            {/* Join existing room */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <label htmlFor="vp-room-code" className="mb-2 block text-xs font-semibold text-slate-200">
                Join Friend&apos;s Room Code
              </label>
              <div className="flex gap-2">
                <input
                  id="vp-room-code"
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ABCD"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm uppercase tracking-widest text-white outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  disabled={busy || joinCode.trim().length < 4}
                  onClick={() =>
                    onJoinRoom({ code: joinCode, name: playerName, wsUrl: customWsUrl })
                  }
                  className="shrink-0 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
                >
                  {busy ? 'Joining...' : 'Join'}
                </button>
              </div>
            </div>

            {/* Advanced WebSocket server URL */}
            <div>
              <button
                type="button"
                onClick={() => setShowServerCfg((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-200"
              >
                <Server className="h-3 w-3" aria-hidden="true" />
                {showServerCfg ? 'Hide WebSocket Server URL' : 'Configure WebSocket Server URL'}
              </button>
              {showServerCfg && (
                <div className="mt-1.5">
                  <input
                    type="url"
                    aria-label="WebSocket Server URL"
                    value={customWsUrl}
                    onChange={(e) => setCustomWsUrl(e.target.value)}
                    placeholder="wss://your-visionplay-server.onrender.com/ws"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200 outline-none focus:border-sky-400"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Deploy the included <code className="text-slate-300">Dockerfile</code> on Render/Fly/Cloud Run or run <code className="text-slate-300">npm start</code> locally.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </p>
        )}
      </div>
    </dialog>
  );
};
