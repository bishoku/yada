import { useState } from 'react';
import { Settings, Plus, ArrowRight, Play, Upload, ExternalLink, Info } from 'lucide-react';
import { ExamplePreview } from './components/ExamplePreview';
import { useWelcome } from './hooks/useWelcome';
import { WorkspaceList } from './components/WorkspaceList';
import { CreateWorkspaceForm } from './components/CreateWorkspaceForm';
import { PreferencesModal } from './components/PreferencesModal';
import { DeleteConfirmationModal } from './components/DeleteConfirmationModal';
import { RenameWorkspaceModal } from './components/RenameWorkspaceModal';
import { ImportConflictsModal } from './components/ImportConflictsModal';
import { ImportDialog } from './ImportDialog';
import { useExperienceCopy } from '../../i18n/useExperienceCopy';
import { getStorageDescription } from '../../i18n/formatters';
import { StorageService } from '../../services/storage';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Dialog } from '../ui/Dialog';
import { Toast } from '../ui/Toast';

export const WelcomeScreen = () => {
  const welcome = useWelcome();
  const {
    recentWorkspaces, language, theme, changeLanguage, changeTheme, googleUser, t,
    name, setName, description, setDescription, error, setError, loading,
    showPrefModal, setShowPrefModal, showImportMenu, setShowImportMenu,
    setImportState, setViewMode, workspaceToDelete, setWorkspaceToDelete,
    workspaceToRename, setWorkspaceToRename, renameName, setRenameName, importConflicts,
    handleExport, handleImport, confirmDelete, handleRenameWorkspace, handleCreate, handleQuickStart,
    handleLoadRecent, onGoogleSignIn, folder, creating, handleGrantPermission, handleResolveConflicts, handleCancelConflicts,
  } = welcome;
  const copy = useExperienceCopy();
  const [showCreate,setShowCreate] = useState(false);
  const base = import.meta.env.BASE_URL;
  const permissionWait = folder.waiting && <div role="status" className="yada-permission-note">
    <span>{copy.folderPermission}</span>
    <Button variant="secondary" onClick={folder.cancel}>{t.cancel}</Button>
  </div>;
  return <main className="yada-welcome">
    <div className="yada-welcome-content">
      <header className="yada-welcome-nav">
        <div className="flex items-center gap-2.5"><img src={`${base}pwa-icon.png`} width={32} height={32} alt="YADA" /><span className="font-display text-xl font-semibold tracking-tight">YADA</span></div>
        <IconButton label={t.appPrefTitle} disabled={loading} onClick={() => setShowPrefModal(true)}><Settings size={19} aria-hidden="true" /></IconButton>
      </header>
      {error && !showCreate && <Toast variant="error" onDismiss={() => setError(null)}>{error}</Toast>}
      {StorageService.getLocalFolder()?.sessionOnly && <p role="status" className="yada-permission-note">{copy.folderSession}</p>}
      {!showCreate && permissionWait}
      <section className="yada-start-card" aria-labelledby="welcome-title">
        <div className="yada-start-copy">
          <p className="yada-eyebrow">{copy.welcomeEyebrow}</p>
          <h1 id="welcome-title">{copy.welcomeTitle}</h1>
          <p className="yada-start-description">{copy.welcomeDescription}</p>
          <div className="yada-start-actions">
            <Button disabled={loading} busy={creating === 'blank'} onClick={() => { void handleQuickStart(); }}><Plus size={18} aria-hidden="true" />{copy.newDiagram}</Button>
            <Button variant="secondary" disabled={loading || !welcome.homeExample.diagram} busy={creating === 'example'} onClick={() => { void handleQuickStart(true); }}><Play size={17} aria-hidden="true" />{copy.example}</Button>
            <Button variant="secondary" disabled={loading} onClick={()=>setShowImportMenu(true)}><Upload size={16}/>{copy.import}</Button>
          </div>
          <Button variant="ghost" disabled={loading} className="yada-named-workspace" onClick={() => { setError(null); setShowCreate(true); }}>{copy.namedWorkspace}<ArrowRight size={15} aria-hidden="true" /></Button>
        </div>
        <ExamplePreview example={welcome.homeExample} disabled={loading} />
      </section>
      <WorkspaceList recentWorkspaces={recentWorkspaces} loading={loading} language={language} status={folder.status} onRefresh={folder.refresh} onPreferences={() => setShowPrefModal(true)} onGrantPermission={handleGrantPermission} onLoadRecent={handleLoadRecent} onRenameWorkspace={workspace => { setWorkspaceToRename(workspace); setRenameName(workspace.name); }} onExport={handleExport} onDelete={setWorkspaceToDelete} />
      <footer className="yada-welcome-footer">
        <p><Info size={15} aria-hidden="true" />{getStorageDescription(StorageService.getMode(),language)} {StorageService.getLocalFolder()?.getRootHandle()?.name}</p>
        <a href={`${base}diagram.html`} target="_blank" rel="noopener noreferrer">{copy.moreExamples}<ExternalLink size={14} aria-hidden="true" /></a>
      </footer>
    </div>
    {showCreate && <Dialog title={t.createWorkspace} onClose={() => { if (!loading) setShowCreate(false); }}>
      {permissionWait}
      <CreateWorkspaceForm name={name} setName={value => { setName(value); setError(null); }} description={description} setDescription={setDescription} loading={loading} error={error} language={language} onSubmit={handleCreate} onGoogleSignIn={onGoogleSignIn} googleUser={googleUser} />
    </Dialog>}
    <PreferencesModal folderStatus={folder.status} onStorageChange={() => {
      setError(null);
      void folder.refresh();
    }} isOpen={showPrefModal} onClose={() => setShowPrefModal(false)} language={language} theme={theme} onChangeLanguage={changeLanguage} onChangeTheme={changeTheme} />
    <DeleteConfirmationModal workspace={workspaceToDelete} onClose={() => setWorkspaceToDelete(null)} onConfirm={confirmDelete} language={language} />
    <RenameWorkspaceModal workspace={workspaceToRename} renameName={renameName} setRenameName={setRenameName} loading={loading} onClose={() => { setWorkspaceToRename(null); setRenameName(''); }} onSubmit={handleRenameWorkspace} language={language} />
    <ImportConflictsModal importConflicts={importConflicts} onResolve={handleResolveConflicts} onCancel={handleCancelConflicts} language={language} />
    {showImportMenu && <ImportDialog onClose={()=>setShowImportMenu(false)} onProject={handleImport}
      onText={(id,data)=>{setShowImportMenu(false);setImportState(id,data);setViewMode('import-preview');}} />}
  </main>;
};
