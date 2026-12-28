import { lazy, Suspense, useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { useUiCopy } from '../../i18n/useUiCopy';
import { useAppStore } from '../../store/useAppStore';
import { activeProfile } from '../../services/ai/profiles';
const Session = lazy(() => import('./ChatSession'));
export function ChatOverlay() {
  const copy = useUiCopy();
  const id = useAppStore((s) => s.activeDiagramId),
    path = useAppStore((s) => s.currentWorkspace?.path);
  const collab = useAppStore((s) => s.isCollabActive);
  const prefs = useAppStore((s) => s.llmPreferences);
  const profile = activeProfile(prefs);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState<string>();
  const scope = JSON.stringify([path, id]);
  useEffect(() => {
    if (mounted !== scope) setMounted(undefined);
  }, [scope, mounted]);
  if (!id || !path || collab) return null;
  if (
    !profile.apiKey &&
    profile.provider !== 'ollama' &&
    !/localhost|127\.0\.0\.1/.test(profile.apiUrl) &&
    !prefs.profiles?.some(
      (p) => p.apiKey || p.provider === 'ollama' || /localhost|127\.0\.0\.1/.test(p.apiUrl),
    )
  )
    return null;
  return (
    <>
      {!open && (
        <button
          onClick={() => {
            setMounted(scope);
            setOpen(true);
          }}
          title={copy.aIArchitectureAssistant}
          className="fixed bottom-6 right-6 z-50 w-13 h-13 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-600 text-white shadow-xl hover:scale-105 flex items-center justify-center cursor-pointer"
        >
          <Sparkles size={24} />
        </button>
      )}
      {(open || mounted === scope) && (
        <Suspense fallback={null}>
          <Session
            key={JSON.stringify([path, id])}
            id={id}
            path={path}
            open={open}
            close={() => {
              setMounted(scope);
              setOpen(false);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
