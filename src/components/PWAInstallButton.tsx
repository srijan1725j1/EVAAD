import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Download, Smartphone, X, Share, PlusSquare, Check, ShieldCheck, FileDown } from 'lucide-react';
import { EvaadLogo } from './EvaadLogo';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';

export const PWAInstallButton: React.FC = () => {
  const { isInstalled, isIOS, markAsInstalled } = usePWAInstall();
  const { isDark } = useTheme();
  const { t } = useLanguage();
  const [showModal, setShowModal] = useState(false);
  const [downloadingApk, setDownloadingApk] = useState(false);

  // If already running standalone or marked as installed, hide the button completely
  if (isInstalled) {
    return null;
  }

  const handleDownloadApk = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (downloadingApk) return;
    setDownloadingApk(true);
    try {
      const response = await fetch('/evaad.apk', { cache: 'no-store' });
      if (!response.ok) throw new Error('Failed to fetch APK');
      const arrayBuffer = await response.arrayBuffer();
      const blob = new Blob([arrayBuffer], {
        type: 'application/vnd.android.package-archive',
      });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'evaad.apk';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch {
      // Fallback to direct navigation
      window.location.href = '/evaad.apk';
    } finally {
      setDownloadingApk(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        title="Download Android App (.APK)"
        aria-label="Download Android App (.APK)"
        className={`flex items-center justify-center w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-full transition-all cursor-pointer shadow-xs active:scale-95 shrink-0 border ${
          isDark
            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35 hover:border-emerald-400/60'
            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 hover:border-emerald-300'
        }`}
      >
        <Download className={`w-4 h-4 stroke-[2.3] shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
      </button>

      {/* Download Real Android .APK Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div
            className={`relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border p-5 sm:p-6 shadow-2xl ${
              isDark
                ? 'bg-[#090d1a] border-[#1e293b] text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <button
              onClick={() => setShowModal(false)}
              className={`absolute top-4 right-4 p-1.5 rounded-full transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <X className="w-4 h-4" />
            </button>

            {/* App Icon & Title */}
            <div className="flex items-center gap-3.5 mb-4">
              <div
                className={`w-14 h-14 rounded-2xl border flex items-center justify-center shadow-md shrink-0 ${
                  isDark ? 'bg-[#f8fafc] border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <EvaadLogo size={38} showText={false} />
              </div>
              <div>
                <h3 className={`text-base sm:text-lg font-bold tracking-tight flex items-center gap-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  evaad for Android
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    v1.0.0 .APK
                  </span>
                </h3>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Official signed Android package (<code className="font-mono">evaad.apk</code>)
                </p>
              </div>
            </div>

            {/* Direct Real .APK File Download Button */}
            <div className="mb-4">
              <a
                href="/evaad.apk"
                download="evaad.apk"
                onClick={handleDownloadApk}
                className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500 hover:from-emerald-400 hover:to-sky-400 text-white font-bold text-sm shadow-lg shadow-emerald-500/25 transition-all cursor-pointer active:scale-98 no-underline"
              >
                <FileDown className="w-4 h-4 stroke-[2.5]" />
                <span>{downloadingApk ? 'Downloading evaad.apk...' : 'Download evaad.apk (Android)'}</span>
              </a>

              <div className={`mt-2 flex items-center justify-between px-1 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  Signed v1 + v2 APK (`app.evaad.client`)
                </span>
                <span className="font-mono">Android 5.0+</span>
              </div>
            </div>

            {/* How to install the .apk file */}
            <div className={`space-y-3 text-xs ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              <div
                className={`p-3.5 rounded-xl border ${
                  isDark
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : 'bg-emerald-50/80 border-emerald-200'
                }`}
              >
                <div className={`flex items-center gap-2 font-semibold mb-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  <Smartphone className="w-4 h-4 text-emerald-500" />
                  <span>How to install evaad.apk on Android</span>
                </div>
                <ol className={`list-decimal list-inside space-y-1.5 leading-relaxed pl-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  <li>
                    Tap <strong className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>Download evaad.apk</strong> above to save the <code className="font-mono">.apk</code> file to your phone.
                  </li>
                  <li>
                    Open <strong className={isDark ? 'text-white' : 'text-slate-900'}>evaad.apk</strong> from your notification bar or your <strong className={isDark ? 'text-white' : 'text-slate-900'}>Downloads / Files</strong> folder.
                  </li>
                  <li>
                    If prompted by Android, enable <strong className={isDark ? 'text-white' : 'text-slate-900'}>Allow from this source</strong> and tap <strong className={isDark ? 'text-white' : 'text-slate-900'}>Install</strong>.
                  </li>
                </ol>
              </div>

              {isIOS && (
                <div
                  className={`p-3.5 rounded-xl border ${
                    isDark ? 'bg-sky-500/10 border-sky-500/30' : 'bg-sky-50 border-sky-200'
                  }`}
                >
                  <div className={`flex items-center gap-2 font-semibold mb-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    <Smartphone className="w-4 h-4 text-sky-500" />
                    <span>iPhone & iPad (Safari)</span>
                  </div>
                  <p className={`leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    iOS does not support Android <code className="font-mono">.apk</code> files. On iPhone, tap{' '}
                    <Share className="w-3 h-3 inline text-sky-500" /> <strong>Share</strong> →{' '}
                    <PlusSquare className="w-3 h-3 inline text-rose-500" /> <strong>Add to Home Screen</strong>.
                  </p>
                </div>
              )}
            </div>

            <div className={`mt-5 pt-4 border-t flex items-center justify-between gap-2 ${isDark ? 'border-white/[0.08]' : 'border-slate-200'}`}>
              <button
                type="button"
                onClick={() => {
                  markAsInstalled();
                  setShowModal(false);
                }}
                className={`inline-flex items-center gap-1.5 text-[11px] font-mono transition-colors cursor-pointer ${
                  isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-600 hover:text-emerald-700'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>Already installed? Hide button</span>
              </button>
              <button
                onClick={() => setShowModal(false)}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-white/10 hover:bg-white/20 text-white'
                    : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                }`}
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};


