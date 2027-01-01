import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Clock,
  Disc3,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Minimize2,
  Music2,
  Pause,
  Play,
  Plus,
  Power,
  Repeat,
  Repeat1,
  RotateCcw,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import { ARTWORK_ASSETS, EQ_LABELS, EQ_PRESETS } from '../constants/themes';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { prefetchPublicDriveSong } from '../services/driveApi';
import { AppUserStats } from '../services/statsApi';
import { EqPresetId, PhoneTab, Playlist, RepeatMode, Song, ThemeDefinition } from '../types/music';
import { formatBytes, formatSongTitle, formatTime } from '../utils/tamilMetadata';

interface BatteryManagerLike extends EventTarget {
  charging: boolean;
  level: number;
}

interface NetworkInformationLike extends EventTarget {
  type?: string;
  effectiveType?: string;
}

interface NavigatorExtended extends Navigator {
  getBattery?: () => Promise<BatteryManagerLike>;
  connection?: NetworkInformationLike;
}

function getFormattedLiveTime(): string {
  const now = new Date();
  return now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function readNetworkLabel(online: boolean): string {
  if (!online) return '';
  const nav = navigator as NavigatorExtended;
  const conn = nav.connection;
  if (!conn) return 'Wi-Fi';
  if (conn.type === 'wifi') return 'Wi-Fi';
  if (conn.type === 'ethernet') return 'LAN';
  if (conn.effectiveType) {
    const et = conn.effectiveType.toUpperCase();
    if (et === '4G') return '4G';
    if (et === '3G') return '3G';
    if (et === '2G' || et === 'SLOW-2G') return '2G';
  }
  return 'Wi-Fi';
}

interface AndroidPhonePlayerProps {
  theme: ThemeDefinition;
  songs: Song[];
  playlists: Playlist[];
  currentSong: Song | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackRate: number;
  eqEnabled: boolean;
  eqPreset: EqPresetId | 'custom';
  eqGains: [number, number, number, number, number];
  sleepTimerMin: number;
  spectrumBars: number[];
  offlineBytes: number;
  isOnline: boolean;
  userStats?: AppUserStats | null;
  downloadingIds?: Record<string, number>;
  onPlaySong: (songId: string, queueIds?: string[]) => void;
  onTogglePlayPause: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onCycleRate: () => void;
  transposeSemitones?: number;
  onSetTranspose?: (semitones: number) => void;
  onToggleEqEnabled: () => void;
  onApplyEqPreset: (preset: EqPresetId) => void;
  onSetEqBand: (index: number, gain: number) => void;
  onResetEq: () => void;
  onCycleSleepTimer: () => void;
  onToggleFavorite: (songId: string) => void;
  onCacheOffline?: (song: Song) => void;
  onOpenCreatePlaylist: () => void;
  onRequestDeletePlaylist: (playlist: Playlist) => void;
  selectedCategory: 'new' | 'old' | 'classic' | 'devotional' | 'agent' | 'ragam' | 'capture' | 'developer' | null;
  isAgentModalOpen?: boolean;
  isRagamModalOpen?: boolean;
  isCaptureModalOpen?: boolean;
  isDeveloperModalOpen?: boolean;
  onSelectCategory: (
    category: 'new' | 'old' | 'classic' | 'devotional' | 'agent' | 'ragam' | 'capture' | 'developer' | null
  ) => void;
  refreshTrigger?: number;
  isFullZoom?: boolean;
  onExitZoom?: () => void;
}

export const AndroidPhonePlayer: React.FC<AndroidPhonePlayerProps> = ({
  theme,
  songs,
  playlists,
  currentSong,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  volume,
  isMuted,
  shuffle,
  repeatMode,
  playbackRate,
  transposeSemitones = 0,
  onSetTranspose,
  eqEnabled,
  eqPreset,
  eqGains,
  sleepTimerMin,
  spectrumBars,
  offlineBytes,
  isOnline,
  userStats = null,
  onPlaySong,
  onTogglePlayPause,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onCycleRate,
  onToggleEqEnabled,
  onApplyEqPreset,
  onSetEqBand,
  onResetEq,
  onCycleSleepTimer,
  onToggleFavorite,
  onOpenCreatePlaylist,
  onRequestDeletePlaylist,
  selectedCategory,
  isAgentModalOpen = false,
  isRagamModalOpen = false,
  isCaptureModalOpen = false,
  isDeveloperModalOpen = false,
  onSelectCategory,
  refreshTrigger = 0,
  isFullZoom = false,
  onExitZoom,
}) => {
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('player');
  const [phoneSearch, setPhoneSearch] = useState('');
  const [browseFilter, setBrowseFilter] = useState<'all' | 'offline' | 'favorites'>('all');
  const [showEq, setShowEq] = useState(false);
  const [showTransposeBar, setShowTransposeBar] = useState(false);
  const [showUserStatsPopover, setShowUserStatsPopover] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const [railAtTop, setRailAtTop] = useState(true);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const handleDownloadAppClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowInstallGuide(true);
    }
  };

  // Always start / refresh the category circle rail at the very top so the "New" circle is always visible
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    if (refreshTrigger > 0) {
      rail.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      rail.scrollTop = 0;
    }
    setRailAtTop(true);
  }, [refreshTrigger]);

  const [clockLabel, setClockLabel] = useState<string>(getFormattedLiveTime);
  const [networkLabel, setNetworkLabel] = useState<string>(() => readNetworkLabel(isOnline));
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [batteryCharging, setBatteryCharging] = useState<boolean>(false);

  useEffect(() => {
    const tick = () => setClockLabel(getFormattedLiveTime());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setNetworkLabel(readNetworkLabel(isOnline));
    const nav = navigator as NavigatorExtended;
    const conn = nav.connection;
    if (!conn) return;
    const handleConnChange = () => setNetworkLabel(readNetworkLabel(navigator.onLine));
    conn.addEventListener('change', handleConnChange);
    return () => conn.removeEventListener('change', handleConnChange);
  }, [isOnline]);

  useEffect(() => {
    let mounted = true;
    let batteryObj: BatteryManagerLike | null = null;
    const nav = navigator as NavigatorExtended;

    const updateBattery = () => {
      if (!mounted || !batteryObj) return;
      setBatteryLevel(Math.round(batteryObj.level * 100));
      setBatteryCharging(batteryObj.charging);
    };

    if (typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((battery) => {
          if (!mounted) return;
          batteryObj = battery;
          updateBattery();
          battery.addEventListener('levelchange', updateBattery);
          battery.addEventListener('chargingchange', updateBattery);
        })
        .catch(() => {
          // Battery API restricted on this browser
        });
    }

    return () => {
      mounted = false;
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', updateBattery);
        batteryObj.removeEventListener('chargingchange', updateBattery);
      }
    };
  }, []);

  const offlineSongs = useMemo(() => songs.filter((s) => s.isOfflineCached), [songs]);

  const phoneFilteredSongs = useMemo(() => {
    const q = phoneSearch.trim().toLowerCase();
    let list = songs;
    if (browseFilter === 'offline') list = list.filter((s) => s.isOfflineCached);
    else if (browseFilter === 'favorites') list = list.filter((s) => s.favorite);

    if (q) {
      list = list.filter((s) => {
        const haystack = [
          formatSongTitle(s.title),
          s.movie,
          s.composer,
          s.singers,
          s.folderPath,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }
    return list.slice(0, 120);
  }, [songs, phoneSearch, browseFilter]);

  const progressRatio = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const batteryFillPct = batteryLevel !== null ? Math.max(8, Math.min(100, batteryLevel)) : 88;
  const batteryFillColor = batteryCharging
    ? theme.accent
    : batteryLevel !== null && batteryLevel <= 15
    ? '#ef4444'
    : batteryLevel !== null && batteryLevel <= 30
    ? '#f59e0b'
    : theme.phoneText;

  const activeHeaderTitle =
    phoneTab === 'player'
      ? showEq
        ? TA.phoneHeaders.eq
        : ''
      : phoneTab === 'browse'
      ? TA.phoneHeaders.browse
      : phoneTab === 'playlists'
      ? TA.phoneHeaders.playlists
      : TA.phoneHeaders.offline;

  return (
    <section
      aria-label="தமிழ் மொபைல் இசை பிளேயர்"
      className={`relative overflow-hidden flex items-center overscroll-none transition-all duration-500 ease-out ${
        isFullZoom
          ? 'flex-1 min-h-0 w-full rounded-none px-2 sm:px-4 pt-[max(24px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))] sm:py-5 justify-center gap-0 shadow-none'
          : 'shrink-0 rounded-[24px] py-3.5 sm:py-5 px-2.5 sm:px-5 md:px-6 justify-between gap-2 sm:gap-4 md:gap-6 shadow-xl'
      }`}
      style={{
        background: theme.stageGradient,
      }}
    >
      {/* Left-Aligned Compact Android Phone Frame with Breathing Space (Mobile & Tablet Responsive) */}
      <div
        className={`relative flex-1 min-w-0 flex flex-col items-center justify-center transition-all duration-500 ease-out ${
          isFullZoom
            ? 'max-w-[380px] sm:max-w-[430px] md:max-w-[460px]'
            : 'max-w-[234px] sm:max-w-[270px] md:max-w-[296px]'
        }`}
      >
        {/* Hardware Side Keys */}
        <div
          aria-hidden="true"
          className="hidden sm:block absolute -right-[3px] top-[88px] w-[3px] h-[34px] rounded-r-sm bg-[#1b201c]"
        />
        <div
          aria-hidden="true"
          className="hidden sm:block absolute -right-[3px] top-[132px] w-[3px] h-[20px] rounded-r-sm bg-[#1b201c]"
        />

        {/* Android Outer Bezel */}
        <div
          className="relative w-full rounded-[28px] p-[5px] shadow-[0_18px_45px_rgba(0,0,0,0.45)]"
          style={{
            backgroundColor: '#101311',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          {/* Compact Balanced Android Screen — Keeps Volume Control Always Visible on Mobile & Tablet */}
          <div
            className="rounded-[23px] overflow-hidden flex flex-col transition-all duration-500 ease-out"
            style={{
              backgroundColor: theme.phoneBg,
              color: theme.phoneText,
              height: isFullZoom
                ? 'min(82dvh, calc(100dvh - 96px), 710px)'
                : 'clamp(416px, 52dvh, 488px)',
            }}
          >
            {/* Live Android Status Bar with Punch-Hole Camera */}
            <div className="relative flex items-center justify-between px-4 pt-2 pb-1 text-[10.5px] font-medium shrink-0 select-none">
              <span
                className="font-mono-num tracking-tight"
                style={{ color: theme.phoneText }}
                aria-label="தற்போதைய நேரம்"
              >
                {clockLabel}
              </span>

              <div
                aria-hidden="true"
                className="absolute left-1/2 -translate-x-1/2 top-2 w-[11px] h-[11px] rounded-full bg-[#050605] ring-1 ring-white/10 flex items-center justify-center"
              >
                <div className="w-[4px] h-[4px] rounded-full bg-[#15201a]" />
              </div>

              <div className="flex items-center gap-1.5" style={{ color: theme.phoneText }}>
                {isOnline ? (
                  <span
                    className="inline-flex items-center gap-0.5"
                    title={`இணையம் இணைக்கப்பட்டது (${networkLabel})`}
                  >
                    <span className="text-[9px] font-mono-num font-semibold opacity-85">
                      {networkLabel}
                    </span>
                    <Wifi className="w-3 h-3" aria-label="இணையம் இணைக்கப்பட்டது" />
                  </span>
                ) : (
                  <WifiOff className="w-3 h-3 text-amber-400" aria-label="ஆஃப்லைன்" />
                )}

                <span
                  className="inline-flex items-center gap-1"
                  title={
                    batteryLevel !== null
                      ? `மின்கலம் ${batteryLevel}%${batteryCharging ? ' (சார்ஜ் ஆகிறது)' : ''}`
                      : 'மின்கலம்'
                  }
                >
                  {batteryLevel !== null && (
                    <span className="text-[9px] font-mono-num font-semibold opacity-90">
                      {batteryLevel}%
                    </span>
                  )}
                  <span className="relative inline-flex items-center">
                    <span
                      className="relative w-[18px] h-[10px] rounded-[2.5px] border p-[1px] flex items-center"
                      style={{ borderColor: theme.phoneText }}
                    >
                      <span
                        className="h-full rounded-[1px] transition-all duration-300"
                        style={{
                          width: `${batteryFillPct}%`,
                          backgroundColor: batteryFillColor,
                        }}
                      />
                      {batteryCharging && (
                        <Zap
                          className="w-2 h-2 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 fill-current"
                          style={{ color: '#050806' }}
                          aria-label="சார்ஜ் ஆகிறது"
                        />
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className="w-[1.5px] h-[4px] rounded-r-[1px] ml-[1px] opacity-80"
                      style={{ backgroundColor: theme.phoneText }}
                    />
                  </span>
                </span>
              </div>
            </div>

            {/* Compact Inner App Bar */}
            <div
              className="relative z-30 flex items-center justify-between px-3 h-8 border-b shrink-0 select-none"
              style={{ borderColor: theme.phoneBorder }}
            >
              <button
                type="button"
                onClick={() => {
                  if (phoneTab === 'player' && showEq) {
                    setShowEq(false);
                  } else {
                    setPhoneTab(phoneTab === 'player' ? 'browse' : 'player');
                  }
                }}
                className="w-8 h-8 -ml-1 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0"
                style={{ color: theme.phoneText }}
                aria-label={phoneTab === 'player' && !showEq ? TA.phoneHeaders.browse : TA.phoneTabs.player}
              >
                {phoneTab === 'player' && !showEq ? (
                  <Music2 className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                ) : (
                  <ChevronLeft className="w-4 h-4" />
                )}
              </button>

              {isFullZoom && isPlaying && !activeHeaderTitle ? (
                <button
                  type="button"
                  onClick={() => onSelectCategory('agent')}
                  className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full border shadow-xs cursor-pointer transition-transform active:scale-95"
                  style={{
                    backgroundColor: isAgentModalOpen ? theme.accent : theme.phoneSurface,
                    borderColor: isAgentModalOpen ? theme.accent : theme.phoneBorder,
                    color: isAgentModalOpen ? theme.accentText : theme.phoneText,
                  }}
                  title="AI Agent"
                  aria-label="AI Agent"
                >
                  <img
                    src="/assets/categories/ai-agent-robot.png"
                    alt=""
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                  />
                  <span className="text-[10.5px] font-bold tracking-tight whitespace-nowrap">
                    AI Agent
                  </span>
                </button>
              ) : (
                <span className="text-[11.5px] font-semibold leading-normal py-0.5 truncate max-w-[185px] text-center">
                  {activeHeaderTitle}
                </span>
              )}

              <div className="flex items-center gap-0.5 shrink-0">
                {userStats && userStats.totalUsers > 0 && (
                  <div className="relative flex items-center">
                    <button
                      type="button"
                      onClick={() => setShowUserStatsPopover((s) => !s)}
                      className="h-6 px-1.5 rounded-full border inline-flex items-center gap-1 text-[10px] font-mono-num font-bold cursor-pointer transition-opacity hover:opacity-85 shrink-0"
                      style={{
                        backgroundColor: theme.phoneSurface,
                        borderColor: theme.phoneBorder,
                        color: theme.phoneText,
                      }}
                      title={`மொத்த பயனர்கள்: ${userStats.totalUsers} (உலாவி: ${userStats.browserUsers}, நிறுவியது: ${userStats.installedUsers})`}
                      aria-label={`மொத்த பயனர்கள் ${userStats.totalUsers}`}
                    >
                      <Users className="w-2.5 h-2.5" style={{ color: theme.accent }} />
                      <span>
                        {userStats.totalUsers >= 1000
                          ? `${(userStats.totalUsers / 1000).toFixed(1).replace(/\.0$/, '')}k`
                          : userStats.totalUsers}
                      </span>
                    </button>

                    {showUserStatsPopover && (
                      <div
                        role="dialog"
                        aria-label="பயனர் எண்ணிக்கை விவரம்"
                        className="absolute top-full right-0 mt-1.5 w-44 rounded-xl p-2.5 border shadow-2xl z-40 text-[10.5px] space-y-1"
                        style={{
                          backgroundColor: theme.surfaceElevated,
                          borderColor: theme.accent,
                          color: theme.textPrimary,
                        }}
                      >
                        <div
                          className="flex items-center justify-between font-bold pb-1 border-b"
                          style={{ borderColor: theme.border }}
                        >
                          <span>மொத்த பயனர்கள்</span>
                          <span className="font-mono-num" style={{ color: theme.accent }}>
                            {userStats.totalUsers}
                          </span>
                        </div>
                        <div className="flex items-center justify-between" style={{ color: theme.textMuted }}>
                          <span>உலாவி (Browser)</span>
                          <span className="font-mono-num font-semibold" style={{ color: theme.textPrimary }}>
                            {userStats.browserUsers}
                          </span>
                        </div>
                        <div className="flex items-center justify-between" style={{ color: theme.textMuted }}>
                          <span>நிறுவியது (Installed)</span>
                          <span className="font-mono-num font-semibold" style={{ color: theme.textPrimary }}>
                            {userStats.installedUsers}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {isFullZoom && isPlaying && Boolean(activeHeaderTitle) && (
                  <button
                    type="button"
                    onClick={() => onSelectCategory('agent')}
                    className="w-7 h-7 rounded-full flex items-center justify-center overflow-hidden border cursor-pointer shrink-0 transition-transform active:scale-95"
                    style={{
                      borderColor: isAgentModalOpen ? theme.accent : theme.phoneBorder,
                    }}
                    title="AI Agent"
                    aria-label="AI Agent"
                  >
                    <img
                      src="/assets/categories/ai-agent-robot.png"
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </button>
                )}

                {isFullZoom && onExitZoom && (
                  <button
                    type="button"
                    onClick={onExitZoom}
                    className="w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    style={{ color: theme.phoneMuted }}
                    aria-label="சிறிதாக்கு"
                    title="சிறிதாக்கு"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setPhoneTab('player');
                    setShowEq((s) => !s);
                  }}
                  className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 relative"
                  style={{
                    color:
                      (showEq && phoneTab === 'player') || (eqEnabled && eqPreset !== 'flat')
                        ? theme.accent
                        : theme.phoneMuted,
                  }}
                  aria-label={TA.phoneHeaders.eq}
                  title={TA.phoneHeaders.eq}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {eqEnabled && eqPreset !== 'flat' && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full absolute top-1.5 right-1.5"
                      style={{ backgroundColor: theme.accent }}
                    />
                  )}
                </button>
              </div>
            </div>

            {/* Main Screen Content — Locked in Player/EQ so Mobile Touch Sliders Never Move Player */}
            <div
              onScroll={(e) => {
                if (phoneTab === 'player' && e.currentTarget.scrollTop !== 0) {
                  e.currentTarget.scrollTop = 0;
                }
              }}
              className={`flex-1 min-h-0 px-3 py-1.5 ${
                phoneTab === 'player'
                  ? 'overflow-hidden touch-none overscroll-none select-none'
                  : 'overflow-y-auto isai-scroll overscroll-contain'
              }`}
            >
              {/* TAB 1: NOW PLAYING / EQUALIZER */}
              {phoneTab === 'player' && (
                <div
                  className={`flex flex-col h-full min-h-0 justify-between ${
                    isFullZoom ? 'gap-2.5 sm:gap-3' : 'gap-1.5'
                  }`}
                >
                  {showEq ? (
                    <div
                      className="flex flex-col h-full justify-between gap-2 touch-none overscroll-none select-none"
                      onTouchMove={(e) => e.stopPropagation()}
                    >
                      {/* EQ Power Toggle + Reset Bar */}
                      <div className="flex items-center justify-between gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={onToggleEqEnabled}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer"
                          style={{
                            backgroundColor: eqEnabled ? theme.accent : theme.phoneSurface,
                            color: eqEnabled ? theme.accentText : theme.phoneMuted,
                            border: `1px solid ${eqEnabled ? theme.accent : theme.phoneBorder}`,
                          }}
                        >
                          <Power className="w-3 h-3" />
                          <span>{eqEnabled ? TA.player.eqOn : TA.player.eqOff}</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                          {eqPreset === 'custom' && eqEnabled && (
                            <span
                              className="text-[10px] font-semibold"
                              style={{ color: theme.accent }}
                            >
                              {TA.player.eqCustom}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={onResetEq}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-medium cursor-pointer border"
                            style={{
                              backgroundColor: theme.phoneSurface,
                              borderColor: theme.phoneBorder,
                              color: theme.phoneMuted,
                            }}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{TA.player.eqReset}</span>
                          </button>
                        </div>
                      </div>

                      {/* EQ Presets Grid */}
                      <div className="grid grid-cols-3 gap-1 shrink-0">
                        {EQ_PRESETS.map((preset) => {
                          const active = eqEnabled && eqPreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => onApplyEqPreset(preset.id)}
                              className="py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer truncate leading-normal"
                              style={{
                                backgroundColor: active ? theme.accent : theme.phoneSurface,
                                color: active ? theme.accentText : theme.phoneText,
                              }}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* 5-Band Web Audio Biquad Filter Sliders (Touch-Locked) */}
                      <div
                        className={`flex-1 min-h-[126px] rounded-2xl px-2.5 py-2 border transition-opacity touch-none overscroll-none flex items-center ${
                          eqEnabled ? 'opacity-100' : 'opacity-45'
                        }`}
                        style={{
                          backgroundColor: theme.phoneSurface,
                          borderColor: theme.phoneBorder,
                        }}
                      >
                        <div className="grid grid-cols-5 gap-1 items-center w-full h-full">
                          {EQ_LABELS.map((label, idx) => (
                            <div
                              key={label}
                              className="flex flex-col items-center justify-between h-full py-0.5 touch-none"
                            >
                              <span
                                className="text-[9.5px] font-mono-num font-semibold"
                                style={{ color: eqEnabled ? theme.accent : theme.phoneMuted }}
                              >
                                {eqGains[idx] > 0 ? `+${eqGains[idx]}` : eqGains[idx]}
                              </span>
                              <div className="h-[88px] w-full flex items-center justify-center touch-none">
                                <input
                                  type="range"
                                  min={-12}
                                  max={12}
                                  step={1}
                                  value={eqGains[idx]}
                                  onChange={(e) => onSetEqBand(idx, Number(e.target.value))}
                                  className="isai-range w-[82px] -rotate-90 touch-none"
                                  style={{
                                    background: `linear-gradient(to right, ${theme.accent} ${
                                      ((eqGains[idx] + 12) / 24) * 100
                                    }%, ${theme.phoneBorder} ${
                                      ((eqGains[idx] + 12) / 24) * 100
                                    }%)`,
                                  }}
                                  aria-label={`${label} சமநிலை`}
                                />
                              </div>
                              <span
                                className="text-[9px] font-mono-num"
                                style={{ color: theme.phoneMuted }}
                              >
                                {label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowEq(false)}
                        className="w-full py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer shrink-0"
                        style={{
                          backgroundColor: theme.phoneSurface,
                          color: theme.phoneText,
                          border: `1px solid ${theme.phoneBorder}`,
                        }}
                      >
                        {TA.player.eqDone}
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Flexible Album Artwork & Live Web Audio Visualizer (Absolute Image Prevents Flex Overflow) */}
                      <div
                        className={`relative w-full flex-1 min-h-[76px] ${
                          isFullZoom ? 'max-h-[340px]' : 'max-h-[144px]'
                        } rounded-xl overflow-hidden shadow-md transition-all duration-500`}
                      >
                        <img
                          src={currentSong?.coverArt || ARTWORK_ASSETS.melody}
                          alt={currentSong ? currentSong.title : TA.player.selectSong}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

                        <div
                          aria-hidden="true"
                          className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-[2.5px] h-6"
                        >
                          {spectrumBars.map((heightPct, i) => (
                            <div
                              key={i}
                              className="flex-1 rounded-full transition-transform duration-100"
                              style={{
                                height: `${Math.max(12, heightPct)}%`,
                                backgroundColor: isPlaying ? theme.accent : 'rgba(255,255,255,0.35)',
                                opacity: isPlaying ? 0.92 : 0.4,
                              }}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Clean Song Title Only — 3pt Smaller on Mobile So Full Text Fits Clearly */}
                      <div className="flex items-center justify-between gap-1.5 h-6 shrink-0">
                        <div className="min-w-0 flex-1">
                          <h2 className="font-display text-[10.5px] sm:text-[11.5px] font-bold truncate leading-snug">
                            {currentSong
                              ? formatSongTitle(currentSong.title)
                              : TA.player.selectSong}
                          </h2>
                        </div>

                        {currentSong && (
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(currentSong.id)}
                            className="w-7 h-7 -mr-1 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-90"
                            aria-label="பிடித்தவை"
                          >
                            <Heart
                              className="w-3.5 h-3.5"
                              style={{
                                color: currentSong.favorite ? theme.accent : theme.phoneMuted,
                                fill: currentSong.favorite ? theme.accent : 'none',
                              }}
                            />
                          </button>
                        )}
                      </div>

                      {/* Seek Scrubber */}
                      <div className="shrink-0">
                        <input
                          type="range"
                          min={0}
                          max={duration || 100}
                          step={0.5}
                          value={Math.min(currentTime, duration || 100)}
                          onChange={(e) => onSeek(Number(e.target.value))}
                          disabled={!currentSong}
                          className="isai-range w-full touch-none"
                          style={{
                            background: `linear-gradient(to right, ${theme.accent} ${progressRatio}%, ${theme.phoneBorder} ${progressRatio}%)`,
                          }}
                          aria-label="பாடல் நேரம்"
                        />
                        <div
                          className="flex items-center justify-between text-[10px] font-mono-num mt-0.5"
                          style={{ color: theme.phoneMuted }}
                        >
                          <span>{formatTime(currentTime)}</span>
                          <span>
                            {isBuffering ? TA.player.loading : formatTime(duration)}
                          </span>
                        </div>
                      </div>

                      {/* Transport Controls — Proportionally Sized */}
                      <div className="flex items-center justify-between px-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={onToggleShuffle}
                          className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                          style={{ color: shuffle ? theme.accent : theme.phoneMuted }}
                          aria-label="கலக்கி இசை"
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={onPrev}
                          className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                          style={{ color: theme.phoneText }}
                          aria-label="முந்தைய பாடல்"
                        >
                          <SkipBack className="w-4 h-4 fill-current" />
                        </button>

                        <button
                          type="button"
                          onClick={onTogglePlayPause}
                          className="w-9 h-9 rounded-full flex items-center justify-center shadow-lg cursor-pointer transition-transform active:scale-95"
                          style={{
                            backgroundColor: theme.accent,
                            color: theme.accentText,
                          }}
                          aria-label={isPlaying ? 'நிறுத்து' : 'இசை'}
                        >
                          {isBuffering ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : isPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={onNext}
                          className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                          style={{ color: theme.phoneText }}
                          aria-label="அடுத்த பாடல்"
                        >
                          <SkipForward className="w-4 h-4 fill-current" />
                        </button>

                        <button
                          type="button"
                          onClick={onCycleRepeat}
                          className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                          style={{ color: repeatMode !== 'off' ? theme.accent : theme.phoneMuted }}
                          aria-label="மீண்டும் இசை"
                        >
                          {repeatMode === 'one' ? (
                            <Repeat1 className="w-3.5 h-3.5" />
                          ) : (
                            <Repeat className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* Utility Controls: Volume (Always Visible), Speed, Transpose, Sleep Timer */}
                      <div
                        className="flex items-center justify-between gap-1 pt-1.5 pb-0.5 border-t shrink-0 min-h-[30px] relative z-20"
                        style={{ borderColor: theme.phoneBorder }}
                      >
                        {showTransposeBar && onSetTranspose && (
                          <div
                            className="absolute bottom-full right-0 mb-1.5 rounded-xl px-2 py-1.5 border shadow-2xl flex items-center gap-1 z-40"
                            style={{
                              backgroundColor: theme.surfaceElevated,
                              borderColor: theme.accent,
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onSetTranspose(transposeSemitones - 1)}
                              disabled={transposeSemitones <= -6}
                              className="w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center cursor-pointer disabled:opacity-35"
                              style={{ backgroundColor: theme.phoneSurface, color: theme.phoneText }}
                              aria-label="Transpose minus"
                            >
                              -
                            </button>
                            {([-2, -1, 0, 1, 2] as const).map((st) => {
                              const activeSt = transposeSemitones === st;
                              const label = st > 0 ? `+${st}` : `${st}`;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => onSetTranspose(st)}
                                  className="px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold cursor-pointer"
                                  style={{
                                    backgroundColor: activeSt ? theme.accent : theme.phoneSurface,
                                    color: activeSt ? theme.accentText : theme.phoneText,
                                  }}
                                >
                                  {label}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => onSetTranspose(transposeSemitones + 1)}
                              disabled={transposeSemitones >= 6}
                              className="w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center cursor-pointer disabled:opacity-35"
                              style={{ backgroundColor: theme.phoneSurface, color: theme.phoneText }}
                              aria-label="Transpose plus"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowTransposeBar(false)}
                              className="w-5 h-5 rounded-md flex items-center justify-center cursor-pointer opacity-75 hover:opacity-100"
                              style={{ color: theme.phoneMuted }}
                              aria-label={TA.pwa.close}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        <div
                          className="flex items-center gap-1 flex-1 min-w-[38px] touch-none"
                          onPointerDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleMute();
                            }}
                            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 cursor-pointer"
                            style={{ color: isMuted || volume === 0 ? theme.accent : theme.phoneMuted }}
                            aria-label="ஒலி அளவு"
                          >
                            {isMuted || volume === 0 ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={isMuted ? 0 : volume}
                            onChange={(e) => onVolumeChange(Number(e.target.value))}
                            onPointerDown={(e) => e.stopPropagation()}
                            onPointerUp={(e) => e.currentTarget.blur()}
                            onTouchStart={(e) => e.stopPropagation()}
                            onTouchEnd={(e) => e.currentTarget.blur()}
                            className="isai-range w-full min-w-[32px] h-[5px] rounded-full touch-none"
                            style={{
                              background: `linear-gradient(to right, ${theme.accent} ${
                                (isMuted ? 0 : volume) * 100
                              }%, ${theme.phoneBorder} ${(isMuted ? 0 : volume) * 100}%)`,
                            }}
                            aria-label="ஒலி அளவு"
                          />
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {onSetTranspose && (
                            <button
                              type="button"
                              onClick={() => setShowTransposeBar((s) => !s)}
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-semibold cursor-pointer whitespace-nowrap"
                              style={{
                                backgroundColor:
                                  transposeSemitones !== 0 ? theme.accent : theme.phoneSurface,
                                color:
                                  transposeSemitones !== 0 ? theme.accentText : theme.phoneMuted,
                              }}
                              title="சுருதி மாற்றம் (Transpose)"
                              aria-label="சுருதி மாற்றம் (Transpose)"
                            >
                              ♫{transposeSemitones > 0 ? `+${transposeSemitones}` : transposeSemitones}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={onCycleRate}
                            className="px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-medium cursor-pointer"
                            style={{
                              backgroundColor: theme.phoneSurface,
                              color: playbackRate !== 1 ? theme.accent : theme.phoneMuted,
                            }}
                            title="வேகம்"
                          >
                            {playbackRate}x
                          </button>

                          <button
                            type="button"
                            onClick={onCycleSleepTimer}
                            className="px-1.5 py-0.5 rounded-md text-[10px] font-medium inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                            style={{
                              backgroundColor: theme.phoneSurface,
                              color: sleepTimerMin > 0 ? theme.accent : theme.phoneMuted,
                            }}
                            title="தூக்க நேரம்காட்டி"
                          >
                            <Clock className="w-2.5 h-2.5" />
                            <span>
                              {sleepTimerMin > 0
                                ? TA.player.sleepMin(sleepTimerMin)
                                : TA.player.sleepOff}
                            </span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: QUICK SONG BROWSE INSIDE PHONE */}
              {phoneTab === 'browse' && (
                <div className="flex flex-col gap-2">
                  <div
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
                    style={{
                      backgroundColor: theme.phoneSurface,
                      borderColor: theme.phoneBorder,
                    }}
                  >
                    <Search className="w-3.5 h-3.5 shrink-0" style={{ color: theme.phoneMuted }} />
                    <input
                      type="text"
                      value={phoneSearch}
                      onChange={(e) => setPhoneSearch(e.target.value)}
                      placeholder={TA.player.searchPlaceholder}
                      className="w-full bg-transparent text-xs focus:outline-none"
                      style={{ color: theme.phoneText }}
                    />
                    {phoneSearch && (
                      <button
                        type="button"
                        onClick={() => setPhoneSearch('')}
                        className="p-0.5 rounded-full cursor-pointer shrink-0 opacity-75 hover:opacity-100"
                        style={{ color: theme.phoneMuted }}
                        aria-label="அழி"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-0.5 p-0.5 rounded-xl [container-type:inline-size]"
                    style={{ backgroundColor: theme.phoneSurface }}
                  >
                    {(
                      [
                        { id: 'all', label: TA.filters.all },
                        { id: 'offline', label: TA.phoneTabs.offline },
                        { id: 'favorites', label: TA.filters.favorites },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setBrowseFilter(tab.id)}
                        className="flex-auto py-1 px-1 text-center font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap leading-tight text-[clamp(7px,4.1cqi,10.5px)]"
                        style={{
                          backgroundColor: browseFilter === tab.id ? theme.accent : 'transparent',
                          color: browseFilter === tab.id ? theme.accentText : theme.phoneMuted,
                        }}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {phoneFilteredSongs.length === 0 ? (
                    <div className="py-8 text-center">
                      <p className="text-xs font-medium" style={{ color: theme.phoneMuted }}>
                        {TA.player.noSearchMatch}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y" style={{ borderColor: theme.phoneBorder }}>
                      {phoneFilteredSongs.map((song) => {
                        const active = currentSong?.id === song.id;
                        return (
                          <button
                            key={song.id}
                            type="button"
                            onMouseEnter={() => {
                              if (!song.isOfflineCached && song.driveFileId) {
                                prefetchPublicDriveSong(song.driveFileId);
                              }
                            }}
                            onClick={() => {
                              onPlaySong(
                                song.id,
                                phoneFilteredSongs.map((s) => s.id)
                              );
                              setPhoneTab('player');
                            }}
                            className="w-full flex items-center gap-2 py-2 text-left transition-colors cursor-pointer min-h-[46px]"
                            style={{ borderColor: theme.phoneBorder }}
                          >
                            <img
                              src={song.coverArt}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p
                                className="text-[12px] font-semibold truncate"
                                style={{ color: active ? theme.accent : theme.phoneText }}
                              >
                                {formatSongTitle(song.title)}
                              </p>
                            </div>
                            {song.isOfflineCached && (
                              <Check
                                className="w-3.5 h-3.5 shrink-0"
                                style={{ color: theme.accent }}
                                aria-label={TA.phoneTabs.offline}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: PLAYLISTS INSIDE PHONE */}
              {phoneTab === 'playlists' && (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={onOpenCreatePlaylist}
                    className="w-full py-2 px-3 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentText,
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{TA.playlistModal.newPlaylist}</span>
                  </button>

                  {playlists.length === 0 ? (
                    <div className="py-8 text-center px-3">
                      <p className="text-xs font-semibold">{TA.player.noPlaylistsYet}</p>
                      <p className="text-[10.5px] mt-1 leading-relaxed" style={{ color: theme.phoneMuted }}>
                        {TA.player.noPlaylistsSub}
                      </p>
                    </div>
                  ) : (
                    playlists.map((pl) => (
                      <div
                        key={pl.id}
                        className="flex items-center gap-2 p-2 rounded-xl border"
                        style={{
                          backgroundColor: theme.phoneSurface,
                          borderColor: theme.phoneBorder,
                        }}
                      >
                        <img
                          src={pl.coverArt}
                          alt={pl.name}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-semibold truncate">{pl.name}</p>
                          <p className="text-[10px] font-mono-num" style={{ color: theme.phoneMuted }}>
                            {pl.songIds.length} {TA.player.tracksUnit}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRequestDeletePlaylist(pl)}
                          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                          style={{ color: theme.phoneMuted }}
                          aria-label={TA.playlistModal.deleteBtn}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={pl.songIds.length === 0}
                          onClick={() => {
                            if (pl.songIds.length > 0) {
                              onPlaySong(pl.songIds[0], pl.songIds);
                              setPhoneTab('player');
                            }
                          }}
                          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                          style={{
                            backgroundColor: theme.accent,
                            color: theme.accentText,
                          }}
                          aria-label={TA.playlistModal.playPlaylist}
                        >
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 4: DOWNLOADS (பதிவிறக்கம்) INSIDE PHONE */}
              {phoneTab === 'offline' && (
                <div className="flex flex-col gap-2.5">
                  <div
                    className="rounded-xl p-3 border"
                    style={{
                      backgroundColor: theme.phoneSurface,
                      borderColor: theme.phoneBorder,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[10.5px]" style={{ color: theme.phoneMuted }}>
                          {TA.phoneTabs.offline}
                        </p>
                        <p className="text-sm font-display font-bold font-mono-num mt-0.5">
                          {offlineSongs.length} · {formatBytes(offlineBytes)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={offlineSongs.length === 0}
                        onClick={() => {
                          if (offlineSongs.length > 0) {
                            onPlaySong(
                              offlineSongs[0].id,
                              offlineSongs.map((s) => s.id)
                            );
                            setPhoneTab('player');
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-[10.5px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        style={{
                          backgroundColor: theme.accent,
                          color: theme.accentText,
                        }}
                      >
                        {TA.player.playOffline}
                      </button>
                    </div>
                  </div>

                  {offlineSongs.length === 0 ? (
                    <div className="py-8 text-center px-2">
                      <p className="text-[11px] leading-relaxed" style={{ color: theme.phoneMuted }}>
                        {TA.player.noOfflineYet}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y" style={{ borderColor: theme.phoneBorder }}>
                      {offlineSongs.slice(0, 60).map((song) => (
                        <button
                          key={song.id}
                          type="button"
                          onClick={() => {
                            onPlaySong(
                              song.id,
                              offlineSongs.map((s) => s.id)
                            );
                            setPhoneTab('player');
                          }}
                          className="w-full flex items-center gap-2 py-2 text-left cursor-pointer min-h-[46px]"
                          style={{ borderColor: theme.phoneBorder }}
                        >
                          <img
                            src={song.coverArt}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p
                              className="text-[12px] font-semibold truncate"
                              style={{
                                color:
                                  currentSong?.id === song.id ? theme.accent : theme.phoneText,
                              }}
                            >
                              {formatSongTitle(song.title)}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Android Bottom Navigation Bar (4th icon: icon-only app download, auto-disabled once installed) */}
            <nav
              aria-label="மொபைல் தாவல்கள்"
              className="grid grid-cols-4 border-t shrink-0 pt-1 pb-1 select-none"
              style={{
                backgroundColor: theme.phoneBg,
                borderColor: theme.phoneBorder,
              }}
            >
              {(
                [
                  { id: 'player', label: TA.phoneTabs.player, Icon: Disc3 },
                  { id: 'browse', label: TA.phoneTabs.browse, Icon: Search },
                  { id: 'playlists', label: TA.phoneTabs.playlists, Icon: ListMusic },
                  { id: 'offline', label: TA.phoneTabs.offline, Icon: Download },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isDownloadTab = id === 'offline';
                const isDisabled = isDownloadTab && isInstalled;
                const active = phoneTab === id && !isDisabled;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      if (isDownloadTab) {
                        if (isInstalled) return;
                        if (isInstallable) {
                          void install();
                          return;
                        }
                      }
                      setPhoneTab(id);
                      if (id !== 'player') setShowEq(false);
                    }}
                    className={`flex flex-col items-center justify-center min-h-[38px] gap-0.5 transition-colors px-0.5 ${
                      isDisabled
                        ? 'opacity-30 cursor-not-allowed pointer-events-none'
                        : 'cursor-pointer'
                    }`}
                    style={{ color: active ? theme.accent : theme.phoneMuted }}
                    title={label}
                    aria-label={label}
                    aria-disabled={isDisabled}
                  >
                    <Icon className="w-4 h-4" />
                    {!isDownloadTab && (
                      <span className="text-[clamp(7.5px,2.2vw,9.5px)] font-semibold tracking-tight leading-normal whitespace-nowrap">
                        {label}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Android Gesture Handle */}
            <div className="flex justify-center pb-1 pt-0.5 shrink-0">
              <div
                aria-hidden="true"
                className="w-20 h-[3.5px] rounded-full opacity-35"
                style={{ backgroundColor: theme.phoneText }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Right-Side Masked Scrollable Song Category Rail (Top to Bottom: New, Old, Classic, Devotional, Developer) */}
      <div
        ref={railRef}
        onScroll={(e) => setRailAtTop(e.currentTarget.scrollTop <= 4)}
        className={`relative z-20 select-none transition-all duration-500 ease-out ${
          isFullZoom
            ? 'w-0 max-w-0 opacity-0 pointer-events-none overflow-hidden p-0 m-0'
            : 'w-[82px] sm:w-[100px] md:w-[116px] shrink-0 overflow-y-auto overscroll-contain touch-pan-y no-scrollbar opacity-100'
        }`}
        style={{
          height: isFullZoom ? '0px' : 'clamp(426px, 53dvh, 498px)',
          maskImage: railAtTop
            ? 'linear-gradient(to bottom, black 0%, black 90%, transparent 100%)'
            : 'linear-gradient(to bottom, transparent 0%, black 7%, black 91%, transparent 100%)',
          WebkitMaskImage: railAtTop
            ? 'linear-gradient(to bottom, black 0%, black 90%, transparent 100%)'
            : 'linear-gradient(to bottom, transparent 0%, black 7%, black 91%, transparent 100%)',
        }}
        aria-label="பாடல் வகைகள்"
      >
        <div className="flex flex-col items-center pt-2 pb-5 gap-3.5 sm:gap-4">
          {(
            [
              { id: 'agent', label: 'AI Agent', image: '/assets/categories/ai-agent-robot.png' },
              { id: 'new', label: '2k Songs', image: '/assets/categories/new.png?v=2' },
              { id: 'old', label: '80s-90s', image: '/assets/categories/old.png?v=2' },
              { id: 'classic', label: 'Classic', image: '/assets/categories/classic.png?v=2' },
              { id: 'devotional', label: 'Devotional', image: '/assets/categories/devotional.png?v=2' },
              { id: 'ragam', label: 'Ragam', image: '/assets/categories/ragam.png?v=3' },
              { id: 'capture', label: 'Capture', image: '/assets/categories/capture.png?v=1' },
              { id: 'developer', label: 'Developer', image: '/assets/categories/developer.png?v=2' },
            ] as const
          ).map((cat) => {
            const active =
              cat.id === 'agent'
                ? Boolean(isAgentModalOpen)
                : cat.id === 'ragam'
                ? Boolean(isRagamModalOpen)
                : cat.id === 'capture'
                ? Boolean(isCaptureModalOpen)
                : cat.id === 'developer'
                ? Boolean(isDeveloperModalOpen)
                : selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() =>
                  cat.id === 'agent' ||
                  cat.id === 'ragam' ||
                  cat.id === 'capture' ||
                  cat.id === 'developer'
                    ? onSelectCategory(cat.id)
                    : onSelectCategory(selectedCategory === cat.id ? null : cat.id)
                }
                className="group flex flex-col items-center gap-1 p-1 rounded-2xl cursor-pointer touch-manipulation focus-visible:outline-none transition-transform duration-200 active:scale-95 shrink-0"
                aria-pressed={active}
              >
                {/* Outer 3D Glass Embossing Cushion when Selected */}
                <span
                  className={`relative rounded-full transition-all duration-200 flex items-center justify-center ${
                    active ? 'p-[4px] scale-110 backdrop-blur-md' : 'p-0 scale-100'
                  }`}
                  style={{
                    background: active
                      ? 'linear-gradient(145deg, rgba(255, 255, 255, 0.52) 0%, rgba(255, 255, 255, 0.16) 52%, rgba(0, 0, 0, 0.22) 100%)'
                      : 'transparent',
                    boxShadow: active
                      ? 'inset 0 2px 3px rgba(255, 255, 255, 0.9), inset 0 -2px 4px rgba(0, 0, 0, 0.35), 0 10px 22px rgba(0, 0, 0, 0.42), 0 2px 6px rgba(255, 255, 255, 0.28)'
                      : 'none',
                  }}
                >
                  <span
                    className="relative w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 rounded-full overflow-hidden block"
                    style={{
                      backgroundColor: 'rgba(6, 12, 8, 0.24)',
                      boxShadow: active
                        ? 'inset 0 2px 4px rgba(255, 255, 255, 0.65), inset 0 -3px 6px rgba(0, 0, 0, 0.45)'
                        : '0 6px 14px rgba(0, 0, 0, 0.25)',
                    }}
                  >
                    <img
                      src={cat.image}
                      alt={cat.label}
                      draggable={false}
                      className="w-full h-full object-cover block pointer-events-none"
                    />
                    {/* Diagonal Glass Specular Gloss Overlay on Selected Circle */}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(135deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0.14) 38%, rgba(255, 255, 255, 0) 58%, rgba(0, 0, 0, 0.2) 100%)',
                          boxShadow:
                            'inset 0 1.5px 2px rgba(255, 255, 255, 0.85), inset 0 -1.5px 3px rgba(0, 0, 0, 0.35)',
                        }}
                      />
                    )}
                  </span>
                </span>
                <span
                  className={`text-[12.5px] sm:text-[13.5px] tracking-tight text-center leading-tight whitespace-nowrap transition-all duration-200 ${
                    active ? 'font-bold scale-105' : 'font-semibold opacity-92'
                  }`}
                  style={{
                    color: '#ffffff',
                    textShadow: active
                      ? '0 2px 6px rgba(0, 0, 0, 0.65), 0 0 8px rgba(255, 255, 255, 0.45)'
                      : '0 1px 3px rgba(0, 0, 0, 0.5)',
                  }}
                >
                  {cat.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl p-5 border shadow-2xl"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-bold">{TA.pwa.iosTitle}</h3>
            <p className="mt-2.5 text-xs leading-relaxed" style={{ color: theme.textMuted }}>
              {isIOS ? TA.pwa.iosStep1 : TA.pwa.browserInstallStep1}
              <br />
              {isIOS ? TA.pwa.iosStep2 : TA.pwa.browserInstallStep2}
            </p>
            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="mt-4 w-full py-2 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentText,
              }}
            >
              {TA.pwa.close}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
