import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Clock,
  Disc3,
  Download,
  Heart,
  ListMusic,
  Loader2,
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
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import { ARTWORK_ASSETS, EQ_LABELS, EQ_PRESETS } from '../constants/themes';
import { prefetchPublicDriveSong } from '../services/driveApi';
import { EqPresetId, PhoneTab, Playlist, RepeatMode, Song, ThemeDefinition } from '../types/music';
import { formatBytes, formatTime } from '../utils/tamilMetadata';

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
  downloadingIds: Record<string, number>;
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
  onToggleEqEnabled: () => void;
  onApplyEqPreset: (preset: EqPresetId) => void;
  onSetEqBand: (index: number, gain: number) => void;
  onResetEq: () => void;
  onCycleSleepTimer: () => void;
  onToggleFavorite: (songId: string) => void;
  onCacheOffline: (song: Song) => void;
  onOpenCreatePlaylist: () => void;
  onRequestDeletePlaylist: (playlist: Playlist) => void;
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
  eqEnabled,
  eqPreset,
  eqGains,
  sleepTimerMin,
  spectrumBars,
  offlineBytes,
  isOnline,
  downloadingIds,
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
  onCacheOffline,
  onOpenCreatePlaylist,
  onRequestDeletePlaylist,
}) => {
  const [phoneTab, setPhoneTab] = useState<PhoneTab>('player');
  const [phoneSearch, setPhoneSearch] = useState('');
  const [browseFilter, setBrowseFilter] = useState<'all' | 'offline' | 'favorites'>('all');
  const [showEq, setShowEq] = useState(false);

  // Live local clock ticking every second
  const [clockLabel, setClockLabel] = useState<string>(getFormattedLiveTime);
  // Live network connection type (Wi-Fi / 4G / 3G / Offline)
  const [networkLabel, setNetworkLabel] = useState<string>(() => readNetworkLabel(isOnline));
  // Live battery percentage & charging status via Battery Status API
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
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.movie.toLowerCase().includes(q) ||
          s.composer.toLowerCase().includes(q) ||
          s.singers.toLowerCase().includes(q)
      );
    }
    return list.slice(0, 80);
  }, [songs, phoneSearch, browseFilter]);

  const progressRatio = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const activeDownloadPct =
    currentSong && downloadingIds[currentSong.id] !== undefined
      ? downloadingIds[currentSong.id]
      : undefined;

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
      className="relative rounded-[30px] py-6 sm:py-8 px-4 sm:px-6 overflow-hidden flex items-center justify-center shadow-2xl"
      style={{
        background: theme.stageGradient,
      }}
    >
      {/* Centered Android Phone Hardware Frame */}
      <div className="relative mx-auto w-full max-w-[336px] flex flex-col items-center justify-center">
        {/* Hardware Side Keys */}
        <div
          aria-hidden="true"
          className="hidden sm:block absolute -right-[3px] top-[116px] w-[3px] h-[46px] rounded-r-sm bg-[#1b201c]"
        />
        <div
          aria-hidden="true"
          className="hidden sm:block absolute -right-[3px] top-[178px] w-[3px] h-[28px] rounded-r-sm bg-[#1b201c]"
        />

        {/* Android Outer Bezel — Clean Symmetrical Rounded Frame */}
        <div
          className="relative w-full rounded-[38px] p-[7px] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
          style={{
            backgroundColor: '#101311',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          {/* Android Screen */}
          <div
            className="rounded-[31px] overflow-hidden flex flex-col"
            style={{
              backgroundColor: theme.phoneBg,
              color: theme.phoneText,
              height: '586px',
            }}
          >
            {/* Live Android Status Bar with Punch-Hole Camera */}
            <div className="relative flex items-center justify-between px-5 pt-2.5 pb-1.5 text-[11px] font-medium shrink-0">
              {/* Live Ticking Local Time */}
              <span
                className="font-mono-num tracking-tight"
                style={{ color: theme.phoneText }}
                aria-label="தற்போதைய நேரம்"
              >
                {clockLabel}
              </span>

              {/* Punch-Hole Front Camera */}
              <div
                aria-hidden="true"
                className="absolute left-1/2 -translate-x-1/2 top-2.5 w-[13px] h-[13px] rounded-full bg-[#050605] ring-1 ring-white/10 flex items-center justify-center"
              >
                <div className="w-[5px] h-[5px] rounded-full bg-[#15201a]" />
              </div>

              {/* Live Wi-Fi / Net Connection + Live Battery Charge */}
              <div className="flex items-center gap-1.5" style={{ color: theme.phoneText }}>
                {isOnline ? (
                  <span
                    className="inline-flex items-center gap-1"
                    title={`இணையம் இணைக்கப்பட்டது (${networkLabel})`}
                  >
                    <span className="text-[9.5px] font-mono-num font-semibold opacity-85">
                      {networkLabel}
                    </span>
                    <Wifi className="w-3.5 h-3.5" aria-label="இணையம் இணைக்கப்பட்டது" />
                  </span>
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" aria-label="ஆஃப்லைன்" />
                )}

                {/* Live Battery Percentage & Dynamic Fill Indicator */}
                <span
                  className="inline-flex items-center gap-1"
                  title={
                    batteryLevel !== null
                      ? `மின்கலம் ${batteryLevel}%${batteryCharging ? ' (சார்ஜ் ஆகிறது)' : ''}`
                      : 'மின்கலம்'
                  }
                >
                  {batteryLevel !== null && (
                    <span className="text-[9.5px] font-mono-num font-semibold opacity-90">
                      {batteryLevel}%
                    </span>
                  )}
                  <span className="relative inline-flex items-center">
                    <span
                      className="relative w-[20px] h-[11px] rounded-[3px] border p-[1.5px] flex items-center"
                      style={{ borderColor: theme.phoneText }}
                    >
                      <span
                        className="h-full rounded-[1.5px] transition-all duration-300"
                        style={{
                          width: `${batteryFillPct}%`,
                          backgroundColor: batteryFillColor,
                        }}
                      />
                      {batteryCharging && (
                        <Zap
                          className="w-2.5 h-2.5 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 fill-current"
                          style={{ color: '#050806' }}
                          aria-label="சார்ஜ் ஆகிறது"
                        />
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className="w-[2px] h-[5px] rounded-r-[1px] ml-[1px] opacity-80"
                      style={{ backgroundColor: theme.phoneText }}
                    />
                  </span>
                </span>
              </div>
            </div>

            {/* Inner App Bar — Generous height so Tamil diacritics never clip */}
            <div
              className="flex items-center justify-between px-4 h-12 border-b shrink-0"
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
                className="w-9 h-9 -ml-1.5 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0"
                style={{ color: theme.phoneText }}
                aria-label={phoneTab === 'player' && !showEq ? TA.phoneHeaders.browse : TA.phoneTabs.player}
              >
                {phoneTab === 'player' && !showEq ? (
                  <Music2 className="w-4 h-4" style={{ color: theme.accent }} />
                ) : (
                  <ChevronLeft className="w-5 h-5" />
                )}
              </button>

              <span className="text-[12.5px] font-semibold leading-normal py-0.5 truncate max-w-[200px] text-center">
                {activeHeaderTitle}
              </span>

              <button
                type="button"
                onClick={() => {
                  setPhoneTab('player');
                  setShowEq((s) => !s);
                }}
                className="w-9 h-9 -mr-1.5 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 relative"
                style={{
                  color:
                    (showEq && phoneTab === 'player') || (eqEnabled && eqPreset !== 'flat')
                      ? theme.accent
                      : theme.phoneMuted,
                }}
                aria-label={TA.phoneHeaders.eq}
                title={TA.phoneHeaders.eq}
              >
                <SlidersHorizontal className="w-4 h-4" />
                {eqEnabled && eqPreset !== 'flat' && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full absolute top-1.5 right-1.5"
                    style={{ backgroundColor: theme.accent }}
                  />
                )}
              </button>
            </div>

            {/* Main Screen Content */}
            <div className="flex-1 overflow-y-auto isai-scroll px-4 py-3">
              {/* TAB 1: NOW PLAYING / EQUALIZER */}
              {phoneTab === 'player' && (
                <div className="flex flex-col h-full justify-between gap-2.5">
                  {showEq ? (
                    <div className="flex flex-col gap-3 py-0.5">
                      {/* EQ Power Toggle + Reset Bar */}
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={onToggleEqEnabled}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                          style={{
                            backgroundColor: eqEnabled ? theme.accent : theme.phoneSurface,
                            color: eqEnabled ? theme.accentText : theme.phoneMuted,
                            border: `1px solid ${eqEnabled ? theme.accent : theme.phoneBorder}`,
                          }}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{eqEnabled ? TA.player.eqOn : TA.player.eqOff}</span>
                        </button>

                        <div className="flex items-center gap-2">
                          {eqPreset === 'custom' && eqEnabled && (
                            <span
                              className="text-[10.5px] font-semibold"
                              style={{ color: theme.accent }}
                            >
                              {TA.player.eqCustom}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={onResetEq}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer border"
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
                      <div className="grid grid-cols-3 gap-1.5">
                        {EQ_PRESETS.map((preset) => {
                          const active = eqEnabled && eqPreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => onApplyEqPreset(preset.id)}
                              className="py-2 px-1.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer truncate leading-normal"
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

                      {/* 5-Band Web Audio Biquad Filter Sliders */}
                      <div
                        className={`rounded-2xl p-3.5 border transition-opacity ${
                          eqEnabled ? 'opacity-100' : 'opacity-45'
                        }`}
                        style={{
                          backgroundColor: theme.phoneSurface,
                          borderColor: theme.phoneBorder,
                        }}
                      >
                        <div className="grid grid-cols-5 gap-2 items-end h-[176px]">
                          {EQ_LABELS.map((label, idx) => (
                            <div key={label} className="flex flex-col items-center h-full justify-between">
                              <span
                                className="text-[10px] font-mono-num font-semibold"
                                style={{ color: eqEnabled ? theme.accent : theme.phoneMuted }}
                              >
                                {eqGains[idx] > 0 ? `+${eqGains[idx]}` : eqGains[idx]}dB
                              </span>
                              <div className="h-[116px] flex items-center justify-center">
                                <input
                                  type="range"
                                  min={-12}
                                  max={12}
                                  step={1}
                                  value={eqGains[idx]}
                                  onChange={(e) => onSetEqBand(idx, Number(e.target.value))}
                                  className="isai-range w-[104px] -rotate-90"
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
                                className="text-[10px] font-mono-num"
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
                        className="w-full py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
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
                      {/* Album Artwork & Live Web Audio Visualizer */}
                      <div className="relative w-full aspect-[1/0.86] rounded-2xl overflow-hidden shadow-md shrink-0">
                        <img
                          src={currentSong?.coverArt || ARTWORK_ASSETS.melody}
                          alt={currentSong ? currentSong.title : TA.player.selectSong}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

                        <div
                          aria-hidden="true"
                          className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-[3px] h-8"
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

                      {/* Song Title & Clean Unboxed Metadata */}
                      <div className="flex items-start justify-between gap-2 pt-0.5">
                        <div className="min-w-0 flex-1">
                          <h2 className="font-display text-[16px] font-bold truncate leading-snug">
                            {currentSong ? currentSong.title : TA.player.selectSong}
                          </h2>
                          <p
                            className="text-[11.5px] truncate mt-0.5"
                            style={{ color: theme.phoneMuted }}
                          >
                            {currentSong
                              ? [currentSong.movie, currentSong.composer, currentSong.year]
                                  .filter(Boolean)
                                  .join(' · ')
                              : TA.player.selectSongSub}
                          </p>
                        </div>

                        {currentSong && (
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(currentSong.id)}
                            className="w-10 h-10 -mr-1.5 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-90"
                            aria-label="பிடித்தவை"
                          >
                            <Heart
                              className="w-[18px] h-[18px]"
                              style={{
                                color: currentSong.favorite ? theme.accent : theme.phoneMuted,
                                fill: currentSong.favorite ? theme.accent : 'none',
                              }}
                            />
                          </button>
                        )}
                      </div>

                      {/* Seek Scrubber */}
                      <div>
                        <input
                          type="range"
                          min={0}
                          max={duration || 100}
                          step={0.5}
                          value={Math.min(currentTime, duration || 100)}
                          onChange={(e) => onSeek(Number(e.target.value))}
                          disabled={!currentSong}
                          className="isai-range w-full"
                          style={{
                            background: `linear-gradient(to right, ${theme.accent} ${progressRatio}%, ${theme.phoneBorder} ${progressRatio}%)`,
                          }}
                          aria-label="பாடல் நேரம்"
                        />
                        <div
                          className="flex items-center justify-between text-[11px] font-mono-num mt-1"
                          style={{ color: theme.phoneMuted }}
                        >
                          <span>{formatTime(currentTime)}</span>
                          <span>
                            {isBuffering ? TA.player.loading : formatTime(duration)}
                          </span>
                        </div>
                      </div>

                      {/* Transport Controls */}
                      <div className="flex items-center justify-between px-1">
                        <button
                          type="button"
                          onClick={onToggleShuffle}
                          className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                          style={{ color: shuffle ? theme.accent : theme.phoneMuted }}
                          aria-label="கலக்கி இசை"
                        >
                          <Shuffle className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={onPrev}
                          className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                          style={{ color: theme.phoneText }}
                          aria-label="முந்தைய பாடல்"
                        >
                          <SkipBack className="w-5 h-5 fill-current" />
                        </button>

                        <button
                          type="button"
                          onClick={onTogglePlayPause}
                          className="w-14 h-14 rounded-full flex items-center justify-center shadow-lg cursor-pointer transition-transform active:scale-95"
                          style={{
                            backgroundColor: theme.accent,
                            color: theme.accentText,
                          }}
                          aria-label={isPlaying ? 'நிறுத்து' : 'இசை'}
                        >
                          {isBuffering ? (
                            <Loader2 className="w-6 h-6 animate-spin" />
                          ) : isPlaying ? (
                            <Pause className="w-6 h-6 fill-current" />
                          ) : (
                            <Play className="w-6 h-6 fill-current ml-0.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={onNext}
                          className="w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                          style={{ color: theme.phoneText }}
                          aria-label="அடுத்த பாடல்"
                        >
                          <SkipForward className="w-5 h-5 fill-current" />
                        </button>

                        <button
                          type="button"
                          onClick={onCycleRepeat}
                          className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                          style={{ color: repeatMode !== 'off' ? theme.accent : theme.phoneMuted }}
                          aria-label="மீண்டும் இசை"
                        >
                          {repeatMode === 'one' ? (
                            <Repeat1 className="w-4 h-4" />
                          ) : (
                            <Repeat className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      {/* Utility Controls: Volume, Speed, Sleep Timer, Offline Cache */}
                      <div
                        className="flex items-center justify-between gap-2 pt-2 border-t"
                        style={{ borderColor: theme.phoneBorder }}
                      >
                        <div className="flex items-center gap-1.5 flex-1 max-w-[112px]">
                          <button
                            type="button"
                            onClick={onToggleMute}
                            className="p-1 cursor-pointer"
                            style={{ color: theme.phoneMuted }}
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
                            className="isai-range w-full"
                            style={{
                              background: `linear-gradient(to right, ${theme.accent} ${
                                (isMuted ? 0 : volume) * 100
                              }%, ${theme.phoneBorder} ${(isMuted ? 0 : volume) * 100}%)`,
                            }}
                            aria-label="ஒலி அளவு"
                          />
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={onCycleRate}
                            className="px-2 py-1 rounded-md text-[10.5px] font-mono-num font-medium cursor-pointer"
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
                            className="px-2 py-1 rounded-md text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            style={{
                              backgroundColor: theme.phoneSurface,
                              color: sleepTimerMin > 0 ? theme.accent : theme.phoneMuted,
                            }}
                            title="தூக்க நேரம்காட்டி"
                          >
                            <Clock className="w-3 h-3" />
                            <span>
                              {sleepTimerMin > 0
                                ? TA.player.sleepMin(sleepTimerMin)
                                : TA.player.sleepOff}
                            </span>
                          </button>

                          {currentSong && (
                            <button
                              type="button"
                              onClick={() => onCacheOffline(currentSong)}
                              disabled={activeDownloadPct !== undefined}
                              className="px-2 py-1 rounded-md text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                              style={{
                                backgroundColor: currentSong.isOfflineCached
                                  ? theme.accent
                                  : theme.phoneSurface,
                                color: currentSong.isOfflineCached
                                  ? theme.accentText
                                  : theme.phoneText,
                              }}
                              title={
                                currentSong.isOfflineCached
                                  ? TA.player.offlineSaved
                                  : TA.player.saveOffline
                              }
                            >
                              {activeDownloadPct !== undefined ? (
                                <span className="font-mono-num">{activeDownloadPct}%</span>
                              ) : currentSong.isOfflineCached ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: QUICK SONG BROWSE INSIDE PHONE */}
              {phoneTab === 'browse' && (
                <div className="flex flex-col gap-2.5">
                  <div
                    className="flex items-center gap-2 px-3 py-2 rounded-xl border"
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
                  </div>

                  <div
                    className="grid grid-cols-3 gap-1 p-1 rounded-xl"
                    style={{ backgroundColor: theme.phoneSurface }}
                  >
                    {(
                      [
                        { id: 'all', label: TA.filters.all },
                        { id: 'offline', label: TA.filters.offline },
                        { id: 'favorites', label: TA.filters.favorites },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setBrowseFilter(tab.id)}
                        className="py-1.5 text-[10.5px] font-semibold rounded-lg transition-colors cursor-pointer truncate"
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
                    <div className="py-12 text-center">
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
                            className="w-full flex items-center gap-2.5 py-2.5 text-left transition-colors cursor-pointer min-h-[54px]"
                            style={{ borderColor: theme.phoneBorder }}
                          >
                            <img
                              src={song.coverArt}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p
                                className="text-[12px] font-semibold truncate"
                                style={{ color: active ? theme.accent : theme.phoneText }}
                              >
                                {song.title}
                              </p>
                              <p
                                className="text-[10.5px] truncate"
                                style={{ color: theme.phoneMuted }}
                              >
                                {song.movie} · {song.composer}
                              </p>
                            </div>
                            {song.isOfflineCached && (
                              <Check
                                className="w-3.5 h-3.5 shrink-0"
                                style={{ color: theme.accent }}
                                aria-label={TA.songList.offlineReady}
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
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenCreatePlaylist}
                    className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentText,
                    }}
                  >
                    <Plus className="w-4 h-4" />
                    <span>{TA.playlistModal.newPlaylist}</span>
                  </button>

                  {playlists.length === 0 ? (
                    <div className="py-10 text-center px-3">
                      <p className="text-xs font-semibold">{TA.player.noPlaylistsYet}</p>
                      <p className="text-[11px] mt-1 leading-relaxed" style={{ color: theme.phoneMuted }}>
                        {TA.player.noPlaylistsSub}
                      </p>
                    </div>
                  ) : (
                    playlists.map((pl) => (
                      <div
                        key={pl.id}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl border"
                        style={{
                          backgroundColor: theme.phoneSurface,
                          borderColor: theme.phoneBorder,
                        }}
                      >
                        <img
                          src={pl.coverArt}
                          alt={pl.name}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[12.5px] font-semibold truncate">{pl.name}</p>
                          <p className="text-[11px] font-mono-num" style={{ color: theme.phoneMuted }}>
                            {pl.songIds.length} {TA.player.tracksUnit}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRequestDeletePlaylist(pl)}
                          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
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
                          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                          style={{
                            backgroundColor: theme.accent,
                            color: theme.accentText,
                          }}
                          aria-label={TA.playlistModal.playPlaylist}
                        >
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 4: OFFLINE VAULT INSIDE PHONE */}
              {phoneTab === 'offline' && (
                <div className="flex flex-col gap-3">
                  <div
                    className="rounded-2xl p-3.5 border"
                    style={{
                      backgroundColor: theme.phoneSurface,
                      borderColor: theme.phoneBorder,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px]" style={{ color: theme.phoneMuted }}>
                          {TA.player.offlineStorage}
                        </p>
                        <p className="text-base font-display font-bold font-mono-num mt-0.5">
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
                        className="px-3 py-2 rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap"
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
                    <div className="py-10 text-center px-2">
                      <p className="text-xs leading-relaxed" style={{ color: theme.phoneMuted }}>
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
                          className="w-full flex items-center gap-2.5 py-2.5 text-left cursor-pointer min-h-[52px]"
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
                              style={{
                                color:
                                  currentSong?.id === song.id ? theme.accent : theme.phoneText,
                              }}
                            >
                              {song.title}
                            </p>
                            <p className="text-[10.5px] truncate" style={{ color: theme.phoneMuted }}>
                              {song.movie} · {formatBytes(song.sizeBytes)}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Android Bottom Navigation Bar (4 Tamil Tabs) */}
            <nav
              aria-label="மொபைல் தாவல்கள்"
              className="grid grid-cols-4 border-t shrink-0 pt-1 pb-2"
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
                const active = phoneTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setPhoneTab(id);
                      if (id !== 'player') setShowEq(false);
                    }}
                    className="flex flex-col items-center justify-center min-h-[46px] gap-0.5 cursor-pointer transition-colors px-1"
                    style={{ color: active ? theme.accent : theme.phoneMuted }}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                    <span className="text-[10px] font-semibold tracking-tight truncate max-w-full">
                      {label}
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Android Gesture Handle */}
            <div className="flex justify-center pb-1.5 pt-0.5 shrink-0">
              <div
                aria-hidden="true"
                className="w-24 h-[4px] rounded-full opacity-35"
                style={{ backgroundColor: theme.phoneText }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
