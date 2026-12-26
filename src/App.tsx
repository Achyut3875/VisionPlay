import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Compass,
  Crosshair,
  Gamepad2,
  Globe,
  Heart,
  Layers,
  PencilRuler,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { OnlineRoomModal } from './components/OnlineRoomModal';
import { QuickEditBar } from './components/QuickEditBar';
import { ScannerModal } from './components/ScannerModal';
import { TouchControls } from './components/TouchControls';
import { VisionPlayEngine } from './engine/gameEngine';
import { CAMPAIGN_LEVELS, SAMPLE_LEVELS } from './engine/samples';
import { soundFX } from './engine/sound';
import type {
  GameGenre,
  HudSnapshot,
  LevelData,
  ModePreference,
  MultiTouchControlsState,
  OnlineRoomInfo,
  PlayMode,
  QuickEditTool,
} from './engine/types';
import { getDefaultWsUrl, OnlineRoomClient } from './net/roomClient';

const INITIAL_TOUCH: MultiTouchControlsState = {
  p1: { left: false, right: false, jump: false, shoot: false, backward: false },
  p2: { left: false, right: false, jump: false, shoot: false, backward: false },
};

const INITIAL_HUD: HudSnapshot = {
  genre: 'arcade',
  playMode: 'solo',
  levelName: SAMPLE_LEVELS[0].name,
  levelNumber: 1,
  score: 0,
  coinsCollected: 0,
  coinsTotal: SAMPLE_LEVELS[0].coins.length,
  wave: 1,
  enemiesRemaining: 0,
  soloHp: 3,
  soloMaxHp: 3,
  blueScore: 0,
  redScore: 0,
  targetScore: 5,
  blueHp: 3,
  redHp: 3,
  winner: null,
  winnerSubtitle: '',
  fps: 60,
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const hasCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasFinePointer = window.matchMedia?.('(pointer: fine)').matches ?? false;
  return hasCoarsePointer || (navigator.maxTouchPoints > 0 && !hasFinePointer);
}

function getInitialRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const code = new URLSearchParams(window.location.search).get('room') || '';
  return code.trim().toUpperCase().slice(0, 6);
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VisionPlayEngine | null>(null);
  const roomClientRef = useRef<OnlineRoomClient | null>(null);

  const [playMode, setPlayMode] = useState<PlayMode>('solo');
  const [modePreference, setModePreference] = useState<ModePreference>('auto');
  const [activeLevel, setActiveLevel] = useState<LevelData>(SAMPLE_LEVELS[0]);
  const [campaignIdx, setCampaignIdx] = useState(0);
  const [sampleCursor, setSampleCursor] = useState(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState<boolean>(() =>
    Boolean(getInitialRoomCodeFromUrl())
  );
  const [initialInviteCode] = useState<string>(() => getInitialRoomCodeFromUrl());
  const [wsUrl, setWsUrl] = useState<string>(() => getDefaultWsUrl());
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomInfo | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const [quickEdit, setQuickEdit] = useState(false);
  const [editTool, setEditTool] = useState<QuickEditTool>('platform');
  const [muted, setMuted] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState<boolean>(() => detectTouchDevice());
  const [touchState, setTouchState] = useState<MultiTouchControlsState>(INITIAL_TOUCH);
  const [toast, setToast] = useState<string | null>(
    'Play 2D Arcade, Shooter, or 360° 3D — or scan any paper sketch!'
  );

  const effectiveGenre: GameGenre = useMemo(() => {
    if (
      modePreference === 'arcade' ||
      modePreference === 'shooter' ||
      modePreference === 'arena360'
    ) {
      return modePreference;
    }
    return activeLevel.detectedType;
  }, [modePreference, activeLevel.detectedType]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const handleAdvanceCampaign = useCallback(() => {
    const nextIdx = (campaignIdx + 1) % CAMPAIGN_LEVELS.length;
    setCampaignIdx(nextIdx);
    const nextLevel = CAMPAIGN_LEVELS[nextIdx];
    setActiveLevel(nextLevel);
    showToast(`Level ${nextIdx + 1}: ${nextLevel.name}`);
  }, [campaignIdx, showToast]);

  // Boot 60fps Canvas Engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new VisionPlayEngine(canvas, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onLevelAdvanceRequest: () => {
        setCampaignIdx((prev) => {
          const nextIdx = (prev + 1) % CAMPAIGN_LEVELS.length;
          setActiveLevel(CAMPAIGN_LEVELS[nextIdx]);
          return nextIdx;
        });
      },
      onLevelEdited: (edited) => {
        setActiveLevel(edited);
      },
      onHostStateEmit: (snapshot) => {
        roomClientRef.current?.sendHostState(snapshot);
      },
      onGuestInputEmit: (input) => {
        roomClientRef.current?.sendGuestInput(input);
      },
    });
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Boot WebSocket Room Client once
  useEffect(() => {
    const client = new OnlineRoomClient({
      onStatusChange: (status) => {
        setWsStatus(status);
        if (status === 'disconnected') {
          setOnlineRoom(null);
          engineRef.current?.setNetworkSession('offline', 'p1', ['p1']);
        }
      },
      onRoomJoined: (room, config) => {
        setRoomError(null);
        setOnlineRoom(room);
        setPlayMode(config.playMode);
        setModePreference(config.genre);
        if (config.level) {
          setActiveLevel(config.level);
        }
        engineRef.current?.setNetworkSession(
          room.isHost ? 'host' : 'guest',
          room.slot,
          room.roster.map((r) => r.slot)
        );
        showToast(
          room.isHost
            ? `Room ${room.code} live! Share the code or invite link with friends.`
            : `Joined Room ${room.code} as ${room.slot.toUpperCase()} (${room.team.toUpperCase()})!`
        );
      },
      onRosterUpdate: (roster, isHost) => {
        setOnlineRoom((prev) => {
          if (!prev) return null;
          const next = { ...prev, roster, isHost };
          engineRef.current?.setNetworkSession(
            isHost ? 'host' : 'guest',
            next.slot,
            roster.map((r) => r.slot)
          );
          return next;
        });
      },
      onConfigUpdated: (config) => {
        setPlayMode(config.playMode);
        setModePreference(config.genre);
        if (config.level) {
          setActiveLevel(config.level);
        }
        showToast('Host updated the arena!');
      },
      onStateSnapshot: (snapshot) => {
        engineRef.current?.applyNetworkSnapshot(snapshot);
      },
      onRemoteInput: (slot, input) => {
        engineRef.current?.setRemoteInput(slot, input);
      },
      onRematch: () => {
        engineRef.current?.restartMatch();
      },
      onError: (message) => {
        setRoomError(message);
      },
    });
    roomClientRef.current = client;

    return () => {
      client.disconnect();
      roomClientRef.current = null;
    };
  }, [showToast]);

  // Load level into engine whenever level / genre / playMode changes
  useEffect(() => {
    engineRef.current?.loadLevel(activeLevel, effectiveGenre, playMode, campaignIdx + 1, false);
    if (onlineRoom?.isHost && (playMode === '1v1' || playMode === '2v2')) {
      roomClientRef.current?.syncHostConfig({
        level: activeLevel,
        genre: effectiveGenre,
        playMode,
      });
    }
  }, [activeLevel, effectiveGenre, playMode, campaignIdx, onlineRoom?.isHost]);

  useEffect(() => {
    engineRef.current?.setQuickEdit(quickEdit, editTool);
  }, [quickEdit, editTool]);

  useEffect(() => {
    engineRef.current?.setTouchControls(touchState);
  }, [touchState]);

  const handleLoadSampleSketch = () => {
    const nextIdx = (sampleCursor + 1) % SAMPLE_LEVELS.length;
    setSampleCursor(nextIdx);
    const sample = SAMPLE_LEVELS[nextIdx];
    setQuickEdit(false);
    setModePreference('auto');
    setActiveLevel(sample);
    if (!onlineRoom && sample.recommendedMode !== playMode) {
      setPlayMode(sample.recommendedMode);
    }
    showToast(`Loaded "${sample.name}" — ${sample.summary}`);
  };

  const handleScannedLevel = (level: LevelData) => {
    setQuickEdit(false);
    setActiveLevel(level);
    if (!onlineRoom && level.recommendedMode !== 'solo' && playMode === 'solo') {
      setPlayMode(level.recommendedMode);
    }
    const engineBadge = level.source?.startsWith('gemini:')
      ? 'Gemini Flash Vision'
      : 'Local Color-CV';
    showToast(`${engineBadge}: ${level.summary}`);
  };

  const handleCreateOnlineRoom = async (params: {
    name: string;
    playMode: '1v1' | '2v2';
    wsUrl: string;
  }) => {
    setRoomError(null);
    setWsUrl(params.wsUrl);
    try {
      await roomClientRef.current?.connect(params.wsUrl);
      roomClientRef.current?.createRoom({
        name: params.name,
        playMode: params.playMode,
        genre: effectiveGenre,
        level: activeLevel,
      });
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Failed to connect to multiplayer server');
    }
  };

  const handleJoinOnlineRoom = async (params: {
    code: string;
    name: string;
    wsUrl: string;
  }) => {
    setRoomError(null);
    setWsUrl(params.wsUrl);
    try {
      await roomClientRef.current?.connect(params.wsUrl);
      roomClientRef.current?.joinRoom(params.code, params.name);
      setRoomModalOpen(false);
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Failed to connect to multiplayer server');
    }
  };

  const handleLeaveOnlineRoom = () => {
    roomClientRef.current?.disconnect();
    setOnlineRoom(null);
    engineRef.current?.setNetworkSession('offline', 'p1', ['p1']);
    showToast('Left online room — switched back to local play.');
  };

  const handleToggleMute = () => {
    const next = soundFX.toggleMute();
    setMuted(next);
  };

  const handleRestart = () => {
    if (onlineRoom && !onlineRoom.isHost) return;
    engineRef.current?.restartMatch();
    if (onlineRoom?.isHost) {
      roomClientRef.current?.sendRematch();
    }
  };

  const controlHint = useMemo(() => {
    if (quickEdit) {
      return 'Quick Edit (Top-Down Map): Drag to draw walls/platforms/hazards · Click for coins/spawn/goal · Right-click to delete';
    }
    if (effectiveGenre === 'arena360') {
      if (onlineRoom) {
        return `360° 3D Online (${onlineRoom.code}): W/S move · A/D or Drag canvas to look 360° · Space/Click shoot · First to 5 wins!`;
      }
      if (playMode !== 'solo') {
        return '360° Split-Screen: P1 (Left) W/S move, A/D turn 360°, F/Space fire  |  P2 (Right) Up/Down move, Left/Right turn, Enter fire';
      }
      return '360° 3D Mode: W/S or Up/Down move · A/D, Q/E, or Drag canvas to turn 360° · Space/Click fire blaster · Reach Green Beacon!';
    }
    if (onlineRoom) {
      return `Online Room ${onlineRoom.code} (${onlineRoom.slot.toUpperCase()} ${onlineRoom.team.toUpperCase()}): WASD / Arrows move & jump · Space/F shoot · First to 5 wins!`;
    }
    if (playMode === '1v1') {
      return 'P1 Blue: WASD + F/Space shoot  |  P2 Red: Arrows + Enter or / shoot  |  First to 5 points wins!';
    }
    if (playMode === '2v2') {
      return 'Team Blue (P1 WASD + F/Space + Bot) vs Team Red (P2 Arrows + Enter/ + Bot)  |  First to 5 wins!';
    }
    if (effectiveGenre === 'shooter') {
      return 'Shooter Mode: WASD / Arrows move & jump · Aim with Mouse + Click or Space (auto-aim on mobile) · R restart';
    }
    return 'Solo Arcade: WASD / Arrows + Space jump · Collect yellow coins, dodge red hazards, reach the green star! · R restart';
  }, [quickEdit, playMode, effectiveGenre, onlineRoom]);

  const isGuest = Boolean(onlineRoom && !onlineRoom.isHost);

  return (
    <div className="flex min-h-dvh flex-col justify-between">
      {/* Compact Top Studio Toolbar */}
      <header className="safe-top border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 py-2">
          {/* Brand + Active Genre Pill */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-emerald-400 text-slate-950 shadow-sm">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-2 leading-tight">
              <span className="text-sm font-extrabold tracking-tight text-white">
                VisionPlay
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                  effectiveGenre === 'arena360'
                    ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                    : effectiveGenre === 'shooter'
                      ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                }`}
              >
                {effectiveGenre === 'arena360'
                  ? '360° 3D'
                  : effectiveGenre === 'shooter'
                    ? 'Shooter'
                    : 'Platformer'}
              </span>
            </div>
          </div>

          {/* Mode Selector: Solo Arcade | 1v1 Local | 2v2 Local */}
          <div
            role="group"
            aria-label="Game play mode"
            className="flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-xs"
          >
            {(
              [
                { id: 'solo', label: 'Solo' },
                { id: '1v1', label: '1v1' },
                { id: '2v2', label: '2v2' },
              ] as { id: PlayMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={isGuest}
                onClick={() => {
                  if (onlineRoom && m.id === 'solo') {
                    handleLeaveOnlineRoom();
                  }
                  setPlayMode(m.id);
                  setQuickEdit(false);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition disabled:opacity-45 ${
                  playMode === m.id
                    ? 'bg-sky-500 text-slate-950 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {m.id !== 'solo' && <Users className="h-3 w-3" aria-hidden="true" />}
                {m.label}
              </button>
            ))}
          </div>

          {/* Genre Switcher: Auto / 2D Arcade / 2D Shooter / 360° 3D */}
          <div
            role="group"
            aria-label="Game genre"
            className="flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-xs"
          >
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'arcade', label: '2D' },
                { id: 'shooter', label: 'Shooter' },
                { id: 'arena360', label: '360° 3D' },
              ] as { id: ModePreference; label: string }[]
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                disabled={isGuest}
                onClick={() => setModePreference(g.id)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition disabled:opacity-45 ${
                  modePreference === g.id
                    ? g.id === 'arena360'
                      ? 'bg-indigo-500 text-white'
                      : g.id === 'shooter'
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {g.id === 'shooter' && <Crosshair className="h-3 w-3" aria-hidden="true" />}
                {g.id === 'arena360' && <Compass className="h-3 w-3" aria-hidden="true" />}
                {g.label}
              </button>
            ))}
          </div>

          {/* Primary Actions + Online Room + Utilities */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRoomModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                onlineRoom
                  ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : 'border border-indigo-500/40 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30'
              }`}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              {onlineRoom
                ? `Room ${onlineRoom.code} (${onlineRoom.roster.length})`
                : 'Online Room'}
            </button>

            <button
              type="button"
              disabled={isGuest}
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-sky-400 disabled:opacity-45"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Scan / Upload
            </button>

            <button
              type="button"
              disabled={isGuest}
              onClick={handleLoadSampleSketch}
              title="Cycle built-in sample sketches (Platformer, Shooter, 360° Maze, 1v1, 2v2)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 hover:text-white disabled:opacity-45"
            >
              <Layers className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Sample
            </button>

            <button
              type="button"
              disabled={isGuest}
              onClick={() => setQuickEdit((q) => !q)}
              aria-pressed={quickEdit}
              aria-label="Toggle Quick Edit mode"
              title="Quick Edit (drag to add/delete platforms & walls)"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition disabled:opacity-45 ${
                quickEdit
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              <PencilRuler className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Edit</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTouchPad((v) => !v)}
              aria-pressed={showTouchPad}
              aria-label="Toggle on-screen touch controls"
              title="Toggle mobile touch controls"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                showTouchPad
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              <Gamepad2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute SFX' : 'Mute SFX'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-rose-400" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              disabled={isGuest}
              onClick={handleRestart}
              aria-label="Restart level or match"
              title="Restart (R)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-45"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Playable Arena */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-2 px-2.5 py-2.5 sm:px-4">
        {/* Live Compact HUD Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/70 px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-white">{hud.levelName}</span>
            {playMode === 'solo' ? (
              <>
                <span className="text-slate-300">
                  Score: <strong className="text-sky-300">{hud.score}</strong>
                </span>
                <span className="text-slate-300">
                  Coins:{' '}
                  <strong className="text-yellow-300">
                    {hud.coinsCollected}/{hud.coinsTotal}
                  </strong>
                </span>
                {(effectiveGenre === 'shooter' || effectiveGenre === 'arena360') && (
                  <>
                    <span className="text-slate-300">
                      Wave: <strong className="text-rose-300">{hud.wave}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-rose-300">
                      {Array.from({ length: hud.soloMaxHp }).map((_, i) => (
                        <Heart
                          key={i}
                          className={`h-3.5 w-3.5 ${
                            i < hud.soloHp
                              ? 'fill-rose-500 text-rose-400'
                              : 'text-slate-700'
                          }`}
                          aria-hidden="true"
                        />
                      ))}
                    </span>
                  </>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-md bg-sky-500/20 px-2 py-0.5 font-bold text-sky-300 ring-1 ring-sky-500/40">
                  Team Blue: {hud.blueScore} / {hud.targetScore}
                </span>
                <span className="text-slate-500">vs</span>
                <span className="rounded-md bg-rose-500/20 px-2 py-0.5 font-bold text-rose-300 ring-1 ring-rose-500/40">
                  Team Red: {hud.redScore} / {hud.targetScore}
                </span>
                {onlineRoom ? (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    Online · {onlineRoom.slot.toUpperCase()}
                  </span>
                ) : (
                  playMode === '2v2' && (
                    <span className="hidden text-[11px] text-slate-400 sm:inline">
                      (2 Humans + 2 AI Teammates)
                    </span>
                  )
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            {toast && (
              <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-sky-200">{toast}</span>
            )}
            <span className="font-mono text-emerald-400/90">{hud.fps} FPS</span>
          </div>
        </div>

        {/* Optional Quick Edit Palette */}
        {quickEdit && (
          <QuickEditBar
            tool={editTool}
            onSelectTool={setEditTool}
            onDone={() => setQuickEdit(false)}
          />
        )}

        {/* Responsive 16:9 HTML5 Canvas Container */}
        <div className="relative mx-auto w-full max-w-[1060px] overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d1322] shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
          <canvas
            ref={canvasRef}
            className={`game-surface block aspect-video w-full ${
              quickEdit || effectiveGenre === 'shooter' || effectiveGenre === 'arena360'
                ? 'cursor-crosshair'
                : ''
            }`}
          />

          {/* Tiny sketch thumbnail badge if current level came from a scanned image (2D modes) */}
          {activeLevel.previewDataUrl && !quickEdit && effectiveGenre !== 'arena360' && (
            <div className="pointer-events-none absolute right-2.5 top-2.5 hidden overflow-hidden rounded-lg border border-slate-600/80 bg-slate-950/80 p-1 shadow-lg sm:block">
              <img
                src={activeLevel.previewDataUrl}
                alt="Scanned source sketch"
                className="h-12 w-20 rounded object-cover"
              />
            </div>
          )}

          {/* Match Win / Level Clear / Game Over 1-Click Overlay */}
          {hud.winner && !quickEdit && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
              <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900/95 p-5 text-center shadow-2xl">
                <div
                  className={`mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl ${
                    hud.winner === 'red' || hud.winner === 'solo-gameover'
                      ? 'bg-rose-500/20 text-rose-400'
                      : hud.winner === 'blue'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  <Trophy className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="text-xl font-extrabold text-white">
                  {hud.winner === 'solo-clear'
                    ? 'Level Cleared!'
                    : hud.winner === 'solo-gameover'
                      ? 'Arena Overrun!'
                      : hud.winner === 'blue'
                        ? 'Team Blue Wins!'
                        : 'Team Red Wins!'}
                </h2>
                <p className="mt-1 text-xs text-slate-300">{hud.winnerSubtitle}</p>

                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {!isGuest ? (
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      {playMode === 'solo' ? 'Play Again' : '1-Click Rematch'}
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Waiting for host rematch...</span>
                  )}
                  {hud.winner === 'solo-clear' && !onlineRoom && (
                    <button
                      type="button"
                      onClick={handleAdvanceCampaign}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                    >
                      Next Level →
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Responsive Touch Controls */}
        <TouchControls
          visible={showTouchPad}
          playMode={playMode}
          genre={effectiveGenre}
          isOnline={Boolean(onlineRoom)}
          state={touchState}
          onChange={setTouchState}
        />

        {/* Compact 1-line Visual Control Hint */}
        <footer className="safe-bottom flex items-center justify-center pt-0.5 text-center text-[11px] font-medium text-slate-400">
          <p>{controlHint}</p>
        </footer>
      </main>

      {/* Camera / Upload Sketch Scanner Modal */}
      <ScannerModal
        open={scannerOpen}
        modePreference={modePreference}
        onClose={() => setScannerOpen(false)}
        onLevelReady={handleScannedLevel}
      />

      {/* Online WebSocket Room Modal */}
      <OnlineRoomModal
        open={roomModalOpen}
        initialJoinCode={initialInviteCode}
        wsUrl={wsUrl}
        connectionStatus={wsStatus}
        activeRoom={onlineRoom}
        errorMsg={roomError}
        onClose={() => setRoomModalOpen(false)}
        onCreateRoom={handleCreateOnlineRoom}
        onJoinRoom={handleJoinOnlineRoom}
        onLeaveRoom={handleLeaveOnlineRoom}
      />
    </div>
  );
}
