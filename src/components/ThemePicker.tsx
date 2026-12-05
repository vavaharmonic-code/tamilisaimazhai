import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Sun } from 'lucide-react';
import { TA } from '../constants/i18n';
import { THEME_LIST } from '../constants/themes';
import { ThemeDefinition, ThemeId } from '../types/music';

interface ThemePickerProps {
  activeTheme: ThemeDefinition;
  onSelectTheme: (id: ThemeId) => void;
}

export const ThemePicker: React.FC<ThemePickerProps> = ({ activeTheme, onSelectTheme }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{
          backgroundColor: activeTheme.surfaceElevated,
          border: `1px solid ${activeTheme.border}`,
          color: activeTheme.textPrimary,
        }}
        aria-expanded={open}
        aria-label={TA.themePicker.label}
      >
        <Palette className="w-3.5 h-3.5" style={{ color: activeTheme.accent }} />
        <span>{activeTheme.name}</span>
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-72 rounded-2xl p-3 shadow-2xl z-50"
          style={{
            backgroundColor: activeTheme.surface,
            border: `1px solid ${activeTheme.border}`,
          }}
        >
          <div
            className="flex items-center justify-between px-1 pb-2 mb-2 border-b"
            style={{ borderColor: activeTheme.border }}
          >
            <span className="text-xs font-semibold" style={{ color: activeTheme.textPrimary }}>
              {TA.themePicker.headerTitle}
            </span>
            <span className="text-[11px]" style={{ color: activeTheme.textMuted }}>
              {activeTheme.isDark ? TA.themePicker.dark : TA.themePicker.light}
            </span>
          </div>

          <div className="space-y-1.5">
            {THEME_LIST.map((theme) => {
              const selected = theme.id === activeTheme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => {
                    onSelectTheme(theme.id);
                    setOpen(false);
                  }}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: selected ? activeTheme.surfaceElevated : 'transparent',
                    border: `1px solid ${selected ? activeTheme.accent : 'transparent'}`,
                  }}
                >
                  <div
                    className="w-9 h-9 rounded-lg shrink-0 flex items-end justify-center overflow-hidden border border-black/15"
                    style={{ background: theme.stageGradient }}
                  >
                    <div
                      className="w-5 h-5 rounded-t-md border-t-2 border-x-2 border-black/80"
                      style={{ backgroundColor: theme.phoneBg }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="text-xs font-semibold truncate"
                        style={{ color: activeTheme.textPrimary }}
                      >
                        {theme.name}
                      </span>
                      {theme.isDark ? (
                        <Moon className="w-3 h-3 shrink-0" style={{ color: activeTheme.textMuted }} />
                      ) : (
                        <Sun className="w-3 h-3 shrink-0" style={{ color: activeTheme.textMuted }} />
                      )}
                    </div>
                    <p
                      className="text-[11px] truncate mt-0.5"
                      style={{ color: activeTheme.textMuted }}
                    >
                      {theme.description}
                    </p>
                  </div>
                  {selected && (
                    <Check className="w-4 h-4 shrink-0" style={{ color: activeTheme.accent }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
