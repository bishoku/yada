import { Field } from '../../ui/Field';
import { Button } from '../../ui/Button';
import { useExperienceCopy } from '../../../i18n/useExperienceCopy';
import { Input, Textarea } from '../../ui/Field';
import React from 'react';
import { FolderPlus, AlertCircle } from 'lucide-react';
import { translations } from '../../../i18n/translations';

interface CreateWorkspaceFormProps {
  name: string;
  setName: (name: string) => void;
  description: string;
  setDescription: (desc: string) => void;
  loading: boolean;
  error: string | null;
  language: 'tr' | 'en';
  onSubmit: (e: React.FormEvent) => void;
  className?: string;
}

export const CreateWorkspaceForm: React.FC<CreateWorkspaceFormProps> = ({
  name,
  setName,
  description,
  setDescription,
  loading,
  error,
  language,
  onSubmit,
  className = '',
}) => {
  const t = translations[language];
  const copy = useExperienceCopy();

  return (
    <div className={`w-full ${className}`}>
      <div>
        <form onSubmit={onSubmit} className="space-y-5">
          <Field label={t.workspaceName} hint={copy.workspaceNameHint}>
            <Input type="text" value={name} onChange={event => setName(event.target.value)} disabled={loading} placeholder={t.workspaceNamePlaceholder} maxLength={50} required autoFocus data-dialog-autofocus="" />
          </Field>
          <Field label={t.description} hint={copy.descriptionHint}>
            <Textarea value={description} onChange={event => setDescription(event.target.value)} disabled={loading} placeholder={t.descriptionPlaceholder} rows={3} maxLength={200} />
          </Field>
          {error && <div className="yada-field-error flex items-start gap-2" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{error}</span></div>}
          <Button type="submit" busy={loading} disabled={!name.trim()} className="w-full"><FolderPlus size={18} aria-hidden="true" />{t.createButton}</Button>
        </form>

      </div>
    </div>
  );
};
