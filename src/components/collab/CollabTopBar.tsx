import { useStore } from 'zustand';
import { collabManager } from '../../services/collab/CollabManager';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { message } from '../../i18n/messages';
import { getPlatformCapabilities } from '../../services/platformCapabilities';
import React, { useState, useEffect } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { Users, Copy, Check, LogOut, Clock } from 'lucide-react';

export const CollabTopBar: React.FC = () => {
  const isCollabActive = useAppStore((s) => s.isCollabActive);
  const collabRoomId = useAppStore((s) => s.collabRoomId);
  const collabRole = useAppStore((s) => s.collabRole);
  const collabPeers = useAppStore((s) => s.collabPeers);
  const collabTimeRemainingMs = useAppStore((s) => s.collabTimeRemainingMs);
  const setCollabTimeRemaining = useAppStore((s) => s.setCollabTimeRemaining);
  const leaveCollabSession = useAppStore((s) => s.leaveCollabSession);
  const openConfirm = useAppStore((s) => s.openConfirm);
  const language = useAppStore((s) => s.language);


  const relay = useStore(collabManager.relay);
  const tr = language === 'tr';
  const decline = () => collabManager.decideRelay(relay, false);
  const [copied, setCopied] = useState(false);

  // Countdown timer effect
  useEffect(() => {
    if (!isCollabActive || !getPlatformCapabilities().canCollaborate) return;

    const interval = setInterval(() => {
      setCollabTimeRemaining(Math.max(0, collabTimeRemainingMs - 1000));
    }, 1000);

    return () => clearInterval(interval);
  }, [isCollabActive, collabTimeRemainingMs, setCollabTimeRemaining]);

  // Auto-leave and persist when room timer expires
  useEffect(() => {
    if (getPlatformCapabilities().canCollaborate && isCollabActive && collabTimeRemainingMs <= 0) {
      leaveCollabSession();
    }
  }, [isCollabActive, collabTimeRemainingMs, leaveCollabSession]);

  if (!isCollabActive || !getPlatformCapabilities().canCollaborate) return null;

  const peers = Object.values(collabPeers);
  const totalUsers = 1 + peers.length;

  const minutes = Math.floor(collabTimeRemainingMs / 60000);
  const seconds = Math.floor((collabTimeRemainingMs % 60000) / 1000);
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const handleCopyLink = async () => {
    const isTauriApp = '__TAURI_INTERNALS__' in window;
    const baseUrl = isTauriApp
      ? 'https://bishoku.github.io/yada/'
      : window.location.origin + window.location.pathname;

    const shareUrl = `${baseUrl}#collab=${collabRoomId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.error('Failed to copy collab url:', e);
    }
  };

  const handleLeave = async () => {
    const confirmed = await openConfirm({
      title: message(language, "CollabTopBar.leaveCollaborationSession"),
      message: message(language, "CollabTopBar.areYouSureYouWantToLeave"),
      confirmText: message(language, "CollabTopBar.leave"),
      cancelText: message(language, "CollabTopBar.cancel"),
      type: 'warning',
    });

    if (confirmed) {
      await leaveCollabSession();
      // Clean URL hash
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  return (
    <div className="absolute inset-x-2 top-2 sm:top-4 mx-auto w-fit max-w-[calc(100%-1rem)] z-40 animate-in fade-in slide-in-from-top-4 duration-300 pointer-events-auto">
      {relay.decision === 'pending' && (
        <Dialog role="alertdialog" onClose={decline}
          title={tr ? 'Doğrudan bağlantı kurulamadı' : 'Direct connection unavailable'}
          description={tr
            ? 'Bazı katılımcılara doğrudan ulaşılamıyor. İzin verirseniz bu oturum boyunca gerektiğinde diyagramın içeriği, düzenlemeler ve imleç hareketleri Cloudflare sunucusu üzerinden iletilecek. Reddederseniz yalnızca doğrudan bağlanan kişilerle eşitleme yapılır.'
            : 'Some participants cannot be reached directly. If you allow it, YADA can send diagram content, edits and cursor movements through Cloudflare when needed for this session. Otherwise, only direct connections will sync.'}>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" autoFocus onClick={decline}>{tr ? 'Yalnızca doğrudan bağlantı' : 'Direct only'}</Button>
            <Button onClick={() => collabManager.decideRelay(relay, true)}>{tr ? 'Bu oturumda izin ver' : 'Allow for this session'}</Button>
          </div>
        </Dialog>
      )}
      {relay.awaitingSnapshot && relay.decision !== 'pending' && (
        <Dialog title={tr ? 'Diyagram bekleniyor' : 'Waiting for the diagram'}
          description={relay.decision === 'declined'
            ? (tr ? 'Yalnızca doğrudan bağlantı kullanılacak. Bağlantıyı bekleyebilir veya oturumdan ayrılabilirsiniz.' : 'Direct connections only. Wait for a connection or leave the session.')
            : (tr ? 'Oturum sahibinin diyagramı henüz ulaşmadı. Bağlantı kurulana kadar düzenleme duraklatıldı.' : 'Editing is paused until the host shares the diagram.')}
          onClose={() => void leaveCollabSession()}>
          <Button className="mt-5" variant="secondary" onClick={() => void leaveCollabSession()}>{message(language, 'CollabTopBar.leaveSession')}</Button>
        </Dialog>
      )}
      <div className="bg-slate-900/90 dark:bg-slate-800/90 backdrop-blur-md border border-slate-700/80 rounded-3xl px-2 sm:px-4 py-2 shadow-2xl flex flex-wrap items-center justify-center gap-2 sm:gap-x-3.5 text-white">
        {/* Live Indicator */}
        <div className="flex items-center gap-2 pr-1">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
          </span>
          <span className="text-xs font-semibold tracking-wide uppercase text-emerald-400">
            {message(language, "CollabTopBar.live")}
          </span>
        </div>

        <div className="h-4 w-px bg-slate-700" />

        {relay.needed && (relay.decision === 'declined' || (relay.decision === 'allowed' && relay.waiting)) && (
          <span role="status" className="order-last basis-full text-center text-xs text-amber-300">{tr ? 'Bazı katılımcılar eşitlenmiyor' : 'Some participants are not syncing'}</span>
        )}
        {/* User Avatars & Count */}
        <div className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-slate-400" />
          <div className="hidden sm:flex -space-x-1.5 items-center">
            {/* Host / Self Badge */}
            <div
              className="w-6 h-6 rounded-full border-2 border-slate-900 flex items-center justify-center text-[10px] font-bold text-white shadow-sm"
              style={{ backgroundColor: '#3B82F6' }}
              title={message(language, "CollabTopBar.you")}
            >
              {collabRole === 'host' ? 'H' : 'Y'}
            </div>

            {/* Remote Peers */}
            {peers.map((peer) => (
              <div
                key={peer.peerId}
                className="w-6 h-6 rounded-full border-2 border-slate-900 flex items-center justify-center text-[10px] font-bold text-white shadow-sm"
                style={{ backgroundColor: peer.color }}
                title={peer.name}
              >
                {peer.name.charAt(0).toUpperCase()}
              </div>
            ))}
          </div>
          <span className="text-xs font-medium text-slate-300 ml-1">
            {totalUsers}/4
          </span>
        </div>

        <div className="h-4 w-px bg-slate-700" />

        {/* Timer */}
        <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono">
          <Clock className="w-3.5 h-3.5 text-amber-400" />
          <span>{formattedTime}</span>
        </div>

        <div className="h-4 w-px bg-slate-700" />

        {/* Copy Invite Link */}
        <button
          onClick={handleCopyLink}
          className="flex min-h-8 items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-medium text-slate-200 transition-colors"
          title={message(language, "CollabTopBar.copyInviteLink")}
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-400">{message(language, "CollabTopBar.copied")}</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3 text-slate-300" />
              <span>{message(language, "CollabTopBar.invite")}</span>
            </>
          )}
        </button>

        {/* Leave Button */}
        <button
          onClick={handleLeave}
          className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-red-500/20 text-slate-300 hover:text-red-400 transition-colors"
          title={message(language, "CollabTopBar.leaveSession")}
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
