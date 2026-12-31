import { Input } from '../../ui/Field';
import { ModalSurface } from '../../ui/ModalSurface';
import { message } from '../../../i18n/messages';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Share2, Lock, Copy, CheckCircle2, AlertCircle, ExternalLink, Eye, Link2, Loader2 } from 'lucide-react';
import { useAppStore } from '../../../store/useAppStore';
import { uploadShare } from '../../../utils/shareUtils';
import { translations } from '../../../i18n/translations';

interface ShareModalProps {
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({ onClose }) => {
  const logicalData = useAppStore((s) => s.logicalData);
  const visualData = useAppStore((s) => s.visualData);
  const currentView = useAppStore((s) => s.currentView);
  const language = useAppStore((s) => s.language);

  const t = translations[language];

  const [pin, setPin] = useState('');
  const [usePin, setUsePin] = useState(false);
  const [useEmbed, setUseEmbed] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);



  // Clear stale link when options change (don't auto-generate)
  useEffect(() => {
    setShareUrl('');
    setError(null);
    setCopied(false);
  }, [usePin, pin, useEmbed]);

  const generateLink = async () => {
    setIsGenerating(true);
    setError(null);
    setShareUrl('');
    setCopied(false);

    try {
      // Gather current workspace data to share
      const sharePayload = {
        logicalData,
        visualData,
        currentView
      };

      // Upload to Cloudflare KV and get a short reference ID
      const refId = await uploadShare(
        sharePayload,
        usePin && pin.length >= 4 ? pin : undefined
      );

      // In Tauri desktop app, window.location.origin is localhost — use production URL instead
      const isTauriApp = '__TAURI_INTERNALS__' in window;
      const baseUrl = isTauriApp
        ? 'https://bishoku.github.io/yada/'
        : window.location.origin + window.location.pathname;

      const query = useEmbed ? `?embed=true&ref=${refId}` : `?ref=${refId}`;
      const url = `${baseUrl}${query}`;

      setShareUrl(url);
    } catch (err: any) {
      if (err.message?.includes('Failed to fetch') || err.name === 'TypeError') {
        setError(t.cloudShareError);
      } else {
        setError(err.message || t.shareGenericError);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateAndCopy = async () => {
    if (isGenerating) return;

    // If link already generated, just copy it
    if (shareUrl) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {
        console.error('Failed to copy', err);
      }
      return;
    }

    // Generate and then copy
    await generateLink();
  };

  // Auto-copy after link is generated
  useEffect(() => {
    if (shareUrl) {
      navigator.clipboard.writeText(shareUrl).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => {});
    }
  }, [shareUrl]);

  return createPortal(
    <ModalSurface label={t.shareTitle} onClose={onClose} width="28rem">
      <div
        className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-6 border-b border-gray-100 dark:border-gray-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center">
              <Share2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                {t.shareTitle}
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {t.shareSubtitle}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Options Section */}
          <div className="bg-gray-50 dark:bg-gray-900/50 p-4 rounded-xl space-y-4">

            {/* Embed Mode Checkbox */}
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox" disabled={isGenerating}
                checked={useEmbed}
                onChange={(e) => setUseEmbed(e.target.checked)}
                className="w-5 h-5 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
              />
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                <Eye className="w-4 h-4 text-indigo-500" />
                {message(language, "ShareModal.embedModeCleanEmbedEmbedTrue")}
              </span>
            </label>

            {/* PIN Protection Checkbox */}
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox" disabled={isGenerating}
                checked={usePin}
                onChange={(e) => {
                    setUsePin(e.target.checked);
                    if (!e.target.checked) setPin('');
                }}
                className="w-5 h-5 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
              />
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-500" />
                {t.encryptWithPin}
              </span>
            </label>

            {usePin && (
              <div className="pl-8 animate-in slide-in-from-top-2">
                <Input
                  type="password" disabled={isGenerating}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder={t.pinPlaceholder}
                  className="w-full"
                  maxLength={8}
                />
                {pin.length > 0 && pin.length < 4 ? (
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-2 font-medium">
                    {message(language, "ShareModal.pINMustBeAtLeast4Characters", { value1: pin.length })}
                  </p>
                ) : (
                  <p className="text-xs text-gray-500 mt-2">
                    {t.pinHint}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Share Link Result */}
          <div className="space-y-3">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {t.shareLinkLabel}
            </label>

            {error ? (
              <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-sm text-amber-800 dark:text-amber-300">
                  {error}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {shareUrl && (
                  <Input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="w-full font-mono"
                  />
                )}
                {!shareUrl && <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {message(language, usePin ? 'ShareModal.uploadEncrypted' : 'ShareModal.uploadPublic')}
                </p>}
                <button
                  type="button"
                  onClick={handleGenerateAndCopy}
                  disabled={isGenerating || (usePin && pin.length < 4)}
                  className={`w-full px-4 py-2.5 rounded-lg flex items-center justify-center gap-2 font-medium transition-all cursor-pointer
                    ${isGenerating || (usePin && pin.length < 4)
                      ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 cursor-not-allowed'
                      : copied
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                        : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                    }`}
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      {message(language, "ShareModal.generating")}
                    </>
                  ) : copied ? (
                    <>
                      <CheckCircle2 className="w-5 h-5" />
                      {t.copiedBtn}
                    </>
                  ) : shareUrl ? (
                    <>
                      <Copy className="w-5 h-5" />
                      {t.copyBtn}
                    </>
                  ) : (
                    <>
                      <Link2 className="w-5 h-5" />
                      {message(language, "ShareModal.generateCopy")}
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="text-xs text-gray-500 dark:text-gray-400 bg-blue-50/50 dark:bg-blue-900/10 p-3 rounded-lg flex items-start gap-2">
            <ExternalLink className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              {t.shareNotice}
            </p>
          </div>

        </div>
      </div>
    </ModalSurface>,
    document.body
  );
};
