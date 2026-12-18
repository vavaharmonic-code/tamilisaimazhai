import React, { useEffect, useState } from 'react';
import { Download, Maximize2, Minimize2 } from 'lucide-react';
import { TA } from '../constants/i18n';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ThemeDefinition } from '../types/music';

interface PWAInstallButtonProps {
  theme: ThemeDefinition;
  hideDownloadButton?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  theme,
  hideDownloadButton = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const canFullscreen =
    typeof document !== 'undefined' &&
    Boolean(document.documentElement.requestFullscreen) &&
    !isInstalled;

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside an embedded iframe
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      {!hideDownloadButton && !isInstalled && isInstallable && (
        <button
          type="button"
          onClick={() => void install()}
          className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-90"
          style={{
            backgroundColor: theme.accent,
            color: theme.accentText,
          }}
          title={TA.pwa.installBtn}
          aria-label={TA.pwa.installBtn}
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      )}

      {!hideDownloadButton && !isInstalled && !isInstallable && isIOS && (
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-8 h-8 rounded-lg inline-flex items-center justify-center border cursor-pointer"
          style={{
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.border,
            color: theme.accent,
          }}
          title={TA.pwa.installBtn}
          aria-label={TA.pwa.installBtn}
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      )}

      {canFullscreen && (
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          className="w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors"
          style={{
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.border,
            color: isFullscreen ? theme.accent : theme.textMuted,
          }}
          title={isFullscreen ? TA.pwa.fullscreenExit : TA.pwa.fullscreenEnter}
          aria-label={isFullscreen ? TA.pwa.fullscreenExit : TA.pwa.fullscreenEnter}
        >
          {isFullscreen ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setShowIOSGuide(false)}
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
              {TA.pwa.iosStep1}
              <br />
              {TA.pwa.iosStep2}
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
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
    </div>
  );
};
