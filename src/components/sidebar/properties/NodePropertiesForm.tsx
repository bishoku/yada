import { AppearancePicker } from '../../../features/appearance/AppearancePicker';
import { appearanceCopy, supportsAppearance } from '../../../features/appearance/nodeAppearance';
import type { NodeDisplayMode } from '../../../types';
import { Input } from '../../ui/Field';
import { useId } from 'react';
import { colorLabels } from '../../../i18n/domainLabels';
import { message } from '../../../i18n/messages';
import React, { useState, useEffect, forwardRef, useImperativeHandle, useMemo } from 'react';
import { HandleConfig } from '../../../types';
import { resolveHandles } from '../../../utils/portUtils';
import { ConnectionPointsEditor } from './ConnectionPointsEditor';
import { ActiveNodeProperties } from '../../../types';
import { useAppStore } from '../../../store/useAppStore';
import { KeyValueEditor } from './KeyValueEditor';
import { DeviconSelector } from './DeviconSelector';
import { NodeRegistry } from '../../../registry/NodeRegistry';

export type NodePropertiesFormRef = { submit: () => void; cancel: () => void };

interface NodePropertiesFormProps {
  activeNode: ActiveNodeProperties;
  language: string;
  connectedHandleIds: Set<string>;
  onSubmit: (
    id: string, name: string, type: string, theme: string,
    handles?: HandleConfig[], displayMode?: NodeDisplayMode,
    rotation?: number, customStyles?: any,
    properties?: Record<string, unknown>
  ) => void;
  /** Called immediately on every non-handle field change for live canvas preview */
  onPreview: (
    id: string, name: string, type: string, theme: string,
    displayMode: NodeDisplayMode, rotation: number, customStyles: any,
    properties: Record<string, unknown>
  ) => void;
  onValidationError?: (hasError: boolean) => void;
}

const THEME_COLORS = ['white', 'slate', 'indigo', 'emerald', 'amber', 'rose', 'violet', 'cyan'] as const;
const BG: Record<string, string> = {
  white: 'bg-white border border-slate-300 dark:bg-slate-900 dark:border-slate-700',
  slate: 'bg-slate-500',   indigo: 'bg-indigo-500',  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',   rose: 'bg-rose-500',      violet: 'bg-violet-500',
  cyan: 'bg-cyan-500',
};


/** Compact label used throughout the form */
const Label: React.FC<{ children: React.ReactNode; htmlFor?: string }> = ({ children, htmlFor }) => (
  <label htmlFor={htmlFor} className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider leading-none">
    {children}
  </label>
);

/** Compact text input with auto-select on focus */
const CompactInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = (props) => {
  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.select();
    if (props.onFocus) {
      props.onFocus(e);
    }
  };

  return (
    <Input
      {...props}
      onFocus={handleFocus}
      className={`w-full px-2 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-800 dark:text-slate-200 ${props.className ?? ''}`}
    />
  );
};


/** Thin section divider */
const Divider: React.FC<{ label?: string }> = ({ label }) => (
  <div className="flex items-center gap-2 pt-2 mt-1 border-t border-slate-100 dark:border-slate-800/70">
    {label && <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider whitespace-nowrap">{label}</span>}
    {label && <div className="flex-1 h-px bg-slate-100 dark:bg-slate-800/70" />}
  </div>
);

/**
 * NodePropertiesForm
 * Compact, focused form for editing a single node's properties.
 * All state is local; parent receives values only on submit.
 */
export const NodePropertiesForm = forwardRef<NodePropertiesFormRef, NodePropertiesFormProps>(({
  activeNode,
  language: lang,
  connectedHandleIds,
  onSubmit,
  onPreview,
  onValidationError,
}, ref) => {
  const propertyPrefix = useId();
  const [name, setName] = useState(activeNode.name);
  const [type, setType] = useState(activeNode.type);
  const [theme, setTheme] = useState(activeNode.theme);
  const [handles, setHandles] = useState<HandleConfig[]>([]);
  const [displayMode, setDisplayMode] = useState<NodeDisplayMode>(activeNode.displayMode ?? 'default');
  const [rotation, setRotation] = useState(activeNode.rotation ?? 0);
  const [customStyles, setCustomStyles] = useState<any>(activeNode.customStyles ?? {});
  const [properties, setProperties] = useState<Record<string, unknown>>(activeNode.properties ?? {});

  const nodes = useAppStore((s) => s.logicalData.nodes);
  const nameExists = useMemo(() => {
    return nodes.some(n => n.id !== activeNode.id && n.name.trim().toLowerCase() === name.trim().toLowerCase());
  }, [nodes, activeNode.id, name]);

  useEffect(() => {
    onValidationError?.(nameExists);
  }, [nameExists, onValidationError]);

  // Snapshot of original values — used to reset on cancel
  const [origName, setOrigName] = useState(activeNode.name);
  const [origType, setOrigType] = useState(activeNode.type);
  const [origTheme, setOrigTheme] = useState(activeNode.theme);
  const [origHandles, setOrigHandles] = useState<HandleConfig[]>([]);
  const [origDisplayMode, setOrigDisplayMode] = useState<NodeDisplayMode>(activeNode.displayMode ?? 'default');
  const [origRotation, setOrigRotation] = useState(activeNode.rotation ?? 0);
  const [origCustomStyles, setOrigCustomStyles] = useState<any>(activeNode.customStyles ?? {});
  const [origProperties, setOrigProperties] = useState<Record<string, unknown>>(activeNode.properties ?? {});

  // Sync when active node changes (new selection)
  useEffect(() => {
    const resolved = resolveHandles(activeNode.handles).map((h) => ({ ...h, originalId: h.originalId || h.id }));
    setName(activeNode.name); setOrigName(activeNode.name);
    setType(activeNode.type); setOrigType(activeNode.type);
    setTheme(activeNode.theme); setOrigTheme(activeNode.theme);
    setHandles(resolved); setOrigHandles(resolved);
    setDisplayMode(activeNode.displayMode ?? 'default'); setOrigDisplayMode(activeNode.displayMode ?? 'default');
    setRotation(activeNode.rotation ?? 0); setOrigRotation(activeNode.rotation ?? 0);
    setCustomStyles(activeNode.customStyles ?? {}); setOrigCustomStyles(activeNode.customStyles ?? {});
    setProperties(activeNode.properties ?? {}); setOrigProperties(activeNode.properties ?? {});
  }, [activeNode]);

  // Convenience: preview the current field values (except handles)
  const preview = (overrides?: Partial<{ n: string; t: string; th: string; dm: NodeDisplayMode; r: number; cs: any; props: Record<string, unknown> }>) => {
    const nextName = overrides?.n ?? name;
    // Check if nextName already exists in another node
    const isDup = nodes.some(n => n.id !== activeNode.id && n.name.trim().toLowerCase() === nextName.trim().toLowerCase());
    // If it's a duplicate, preview with origName so the canvas doesn't reflect the duplicate name
    const previewName = isDup ? origName : nextName;

    onPreview(
      activeNode.id,
      previewName,
      overrides?.t ?? type,
      overrides?.th ?? theme,
      overrides?.dm ?? displayMode,
      overrides?.r ?? rotation,
      overrides?.cs ?? customStyles,
      overrides?.props ?? properties,
    );
  };

  useImperativeHandle(ref, () => ({
    submit: () => {
      if (nameExists) return;
      onSubmit(activeNode.id, name, type, theme, handles, displayMode, rotation, customStyles, properties);
    },
    cancel: () => {
      setName(origName); setType(origType); setTheme(origTheme);
      setHandles(origHandles); setDisplayMode(origDisplayMode);
      setRotation(origRotation); setCustomStyles(origCustomStyles);
      setProperties(origProperties);
      // Revert preview to original values
      onPreview(activeNode.id, origName, origType, origTheme, origDisplayMode, origRotation, origCustomStyles, origProperties);
    },
  }), [activeNode.id, name, type, theme, handles, displayMode, rotation, customStyles, properties,
       origName, origType, origTheme, origHandles, origDisplayMode, origRotation, origCustomStyles, origProperties,
       onSubmit, onPreview, nameExists]);

  const isSection = activeNode.type === 'section';
  const canStyle = supportsAppearance(activeNode.type);
  const locale = lang === 'tr' ? 'tr' : 'en';
  const appearance = appearanceCopy[locale];
  const chooseMode = (mode: NodeDisplayMode) => {
    if (mode === displayMode) return;
    const styles = { ...customStyles };
    const nextRotation = mode === origDisplayMode ? origRotation : 0;
    if (mode === origDisplayMode) styles.borderOnly = origCustomStyles.borderOnly;
    else if (mode === 'card') delete styles.borderOnly;
    setDisplayMode(mode);
    setRotation(nextRotation);
    setCustomStyles(styles);
    preview({ dm: mode, r: nextRotation, cs: styles });
  };
  const tr = (t: string, e: string) => lang === 'tr' ? t : e;

  return (
    <div className="flex flex-col gap-2">

      {/* Name */}
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${propertyPrefix}-property-1`}>{message(lang, "NodePropertiesForm.name")}</Label>
        <CompactInput
          value={name}
          onChange={(e) => { setName(e.target.value); preview({ n: e.target.value }); }}
         id={`${propertyPrefix}-property-1`}/>
        {nameExists && (
          <span className="text-xs text-rose-500 font-semibold mt-0.5">
            {message(lang, "NodePropertiesForm.invalidNameAlreadyExists")}
          </span>
        )}
      </div>

      {/* Type / Subtitle Label (not for sections) */}
      {!isSection && (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${propertyPrefix}-property-2`}>{message(lang, "NodePropertiesForm.componentType")}</Label>
          <CompactInput
            value={
              customStyles.customType !== undefined
                ? customStyles.customType
                : (NodeRegistry[type] ? tr(NodeRegistry[type].name.tr, NodeRegistry[type].name.en) : type)
            }
            onChange={(e) => {
              const val = e.target.value;

              // Check if val matches a built-in NodeRegistry definition (by type ID or translated name)
              const matchedDef = Object.values(NodeRegistry).find(
                (def) =>
                  def.category === 'standard' &&
                  (def.type.toLowerCase() === val.trim().toLowerCase() ||
                   def.name.tr.toLowerCase() === val.trim().toLowerCase() ||
                   def.name.en.toLowerCase() === val.trim().toLowerCase())
              );

              let nextType = type;
              const nextStyles = { ...customStyles, customType: val };

              if (matchedDef) {
                nextType = matchedDef.type;
                setType(nextType);
                // Clear devicon/product icon overrides so default icon of matchedDef is shown
                delete nextStyles.productIcon;
                delete nextStyles.productIconColored;
                delete nextStyles.productIconWordmark;
              }

              setCustomStyles(nextStyles);
              preview({ t: nextType, cs: nextStyles });
            }}
            placeholder={message(lang, "NodePropertiesForm.componentTypeCanBeEmpty")}
            list="built-in-component-types"
           id={`${propertyPrefix}-property-2`}/>
          <datalist id="built-in-component-types">
            {Object.values(NodeRegistry)
              .filter((def) => def.category === 'standard')
              .map((def) => (
                <option key={def.type} value={tr(def.name.tr, def.name.en)} />
              ))}
          </datalist>
        </div>
      )}

      {canStyle && <>
        <Divider label={appearance.display} />
        <AppearancePicker language={locale} value={displayMode} onChange={chooseMode} />
      </>}

      {/* Theme color — 4x2 Preset Grid + Custom Color Row */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label>{isSection ? message(lang, "NodePropertiesForm.borderColor") : message(lang, "NodePropertiesForm.componentColor")}</Label>
        </div>

        {/* 4x2 Presets Grid */}
        <div className="grid grid-cols-4 gap-2">
          {THEME_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => {
                setTheme(c);
                const s = { ...customStyles };
                // Keep authored logo and border overrides when changing the palette.
                delete s.backgroundColor;
                setCustomStyles(s);
                preview({ th: c, cs: s });
              }}
              className={`h-5 rounded-full ${BG[c]} hover:scale-105 active:scale-95 transition-transform cursor-pointer flex items-center justify-center ${
                theme === c ? 'ring-2 ring-offset-1 ring-indigo-500 dark:ring-offset-slate-900 scale-105 shadow-sm' : ''
              }`}
              title={colorLabels[lang === 'tr' ? 'tr' : 'en'][c] || c}
            />
          ))}
        </div>

        {/* Custom Color Picker Row */}
        <div className="flex items-center justify-between pt-0.5">
          <Label>{message(lang, "NodePropertiesForm.customColor")}</Label>
          <div className="flex items-center gap-2">
            {theme.startsWith('#') && (
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 font-semibold">
                {theme}
              </span>
            )}
            <div
              className={`w-5 h-5 rounded-full overflow-hidden border border-slate-300 dark:border-slate-700 shrink-0 ${
                theme.startsWith('#') ? 'ring-2 ring-offset-1 ring-indigo-500 dark:ring-offset-slate-900 scale-110 shadow-sm' : 'hover:scale-105 transition-transform'
              }`}
              title={message(lang, "NodePropertiesForm.customColorPicker")}
            >
              <input
                type="color"
                value={theme.startsWith('#') ? theme : '#4f46e5'}
                onChange={(e) => {
                  const val = e.target.value;
                  setTheme(val);
                  const s = { ...customStyles };
                  delete s.backgroundColor;
                  setCustomStyles(s);
                  preview({ th: val, cs: s });
                }}
                className="w-[150%] h-[150%] -translate-x-[15%] -translate-y-[15%] cursor-pointer border-0 p-0 bg-transparent"
              />
            </div>
          </div>
        </div>
        {canStyle && displayMode !== 'icon-only' && (
          <div className="flex flex-col gap-1">
            <Label>{appearance.surface}</Label>
            <div className="flex gap-1" role="group" aria-label={appearance.surface}>
              {(['neutral', 'outline', 'filled'] as const).map(surface => {
                if (surface === 'neutral' && displayMode !== 'card') return null;
                const current = customStyles.borderOnly === false ? 'filled'
                  : displayMode === 'card' && customStyles.borderOnly === undefined ? 'neutral' : 'outline';
                return <button type="button" key={surface} aria-pressed={surface === current}
                  className="flex-1 rounded-lg bg-slate-100 dark:bg-slate-800 py-2 text-xs font-semibold cursor-pointer aria-pressed:bg-indigo-600 aria-pressed:text-white"
                  onClick={() => {
                    const styles = { ...customStyles };
                    if (surface === 'neutral') delete styles.borderOnly;
                    else styles.borderOnly = surface === 'outline';
                    setCustomStyles(styles);
                    preview({ cs: styles });
                  }}>{appearance[surface]}</button>;
              })}
            </div>
          </div>
        )}
      </div>

      {/* Section Visual Controls */}
      {isSection && (
        <div className="flex flex-col gap-2.5 pt-1">
          <Divider label={message(lang, "NodePropertiesForm.sectionVisualSettings")} />

          {/* Section Title Mode (Tag vs Banner vs None) */}
          <div className="flex flex-col gap-1">
            <Label>{message(lang, "NodePropertiesForm.titleMode")}</Label>
            <div className="flex bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5">
              {[
                { id: 'inline', label: message(lang, "NodePropertiesForm.inlineTag") },
                { id: 'header', label: message(lang, "NodePropertiesForm.headerBanner") },
                { id: 'none', label: message(lang, "NodePropertiesForm.none") },
              ].map((m) => {
                const currentMode = customStyles.sectionTitleMode ?? 'inline';
                const active = currentMode === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      const s = { ...customStyles, sectionTitleMode: m.id as 'inline' | 'header' | 'none' };
                      setCustomStyles(s);
                      preview({ cs: s });
                    }}
                    className={`flex-1 py-1 text-xs rounded-md font-semibold transition-colors leading-none ${
                      active
                        ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section Title Alignment (only when title is visible) */}
          {customStyles.sectionTitleMode !== 'none' && (
            <div className="flex flex-col gap-2">
              {/* Title Edge Selection */}
              <div className="flex flex-col gap-1">
                <Label>{message(lang, "NodePropertiesForm.titleEdge")}</Label>
                <div className="flex bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5">
                  {[
                    { id: 'top', label: '↑' },
                    { id: 'right', label: '→' },
                    { id: 'bottom', label: '↓' },
                    { id: 'left', label: '←' },
                  ].map((e) => {
                    const currentEdge = customStyles.sectionTitleEdge ?? 'top';
                    const active = currentEdge === e.id;
                    return (
                      <button
                        key={e.id}
                        onClick={() => {
                          const s = { ...customStyles, sectionTitleEdge: e.id as 'top' | 'right' | 'bottom' | 'left' };
                          setCustomStyles(s);
                          preview({ cs: s });
                        }}
                        className={`flex-1 py-1 text-xs rounded-md font-semibold transition-colors leading-none ${
                          active
                            ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                        }`}
                      >
                        {e.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title Alignment */}
              <div className="flex flex-col gap-1">
                <Label>{message(lang, "NodePropertiesForm.titleAlignment")}</Label>
                <div className="flex bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5">
                  {[
                    { id: 'left', label: message(lang, "NodePropertiesForm.start") },
                    { id: 'center', label: message(lang, "NodePropertiesForm.center") },
                    { id: 'right', label: message(lang, "NodePropertiesForm.end") },
                  ].map((a) => {
                    const currentAlign = customStyles.sectionTitleAlign ?? 'left';
                    const active = currentAlign === a.id;
                    return (
                      <button
                        key={a.id}
                        onClick={() => {
                          const s = { ...customStyles, sectionTitleAlign: a.id as 'left' | 'center' | 'right' };
                          setCustomStyles(s);
                          preview({ cs: s });
                        }}
                        className={`flex-1 py-1 text-xs rounded-md font-semibold transition-colors leading-none ${
                          active
                            ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                        }`}
                      >
                        {a.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Header Color Palette & Custom Picker (only if sectionTitleMode === 'header') */}
          {customStyles.sectionTitleMode === 'header' && (
            <div className="flex flex-col gap-2 p-2 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200/60 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <Label>{message(lang, "NodePropertiesForm.headerColor")}</Label>
                {customStyles.headerBgColor && (
                  <button
                    onClick={() => {
                      const s = { ...customStyles };
                      delete s.headerBgColor;
                      setCustomStyles(s);
                      preview({ cs: s });
                    }}
                    className="text-xs text-slate-400 hover:text-rose-500 underline"
                    title={message(lang, "NodePropertiesForm.reset")}
                  >
                    {message(lang, "NodePropertiesForm.reset")}
                  </button>
                )}
              </div>

              {/* 4x2 Presets Grid */}
              <div className="grid grid-cols-4 gap-2">
                {THEME_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => {
                      const s = { ...customStyles, headerBgColor: c };
                      setCustomStyles(s);
                      preview({ cs: s });
                    }}
                    className={`h-5 rounded-full ${BG[c]} hover:scale-105 active:scale-95 transition-transform cursor-pointer flex items-center justify-center ${
                      customStyles.headerBgColor === c ? 'ring-2 ring-offset-1 ring-indigo-500 dark:ring-offset-slate-900 scale-105 shadow-sm' : ''
                    }`}
                    title={colorLabels[lang === 'tr' ? 'tr' : 'en'][c] || c}
                  />
                ))}
              </div>

              {/* Custom Header Color Picker */}
              <div className="flex items-center justify-between pt-0.5 border-t border-slate-200/40 dark:border-slate-800/80">
                <Label>{message(lang, "NodePropertiesForm.customHeaderColor")}</Label>
                <div className="flex items-center gap-2">
                  {customStyles.headerBgColor?.startsWith('#') && (
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 font-semibold">
                      {customStyles.headerBgColor}
                    </span>
                  )}
                  <div
                    className={`w-5 h-5 rounded-full overflow-hidden border border-slate-300 dark:border-slate-700 shrink-0 ${
                      customStyles.headerBgColor?.startsWith('#') ? 'ring-2 ring-offset-1 ring-indigo-500 dark:ring-offset-slate-900 scale-110 shadow-sm' : 'hover:scale-105 transition-transform'
                    }`}
                    title={message(lang, "NodePropertiesForm.customHeaderColorPicker")}
                  >
                    <input
                      type="color"
                      value={customStyles.headerBgColor?.startsWith('#') ? customStyles.headerBgColor : '#4f46e5'}
                      onChange={(e) => {
                        const val = e.target.value;
                        const s = { ...customStyles, headerBgColor: val };
                        setCustomStyles(s);
                        preview({ cs: s });
                      }}
                      className="w-[150%] h-[150%] -translate-x-[15%] -translate-y-[15%] cursor-pointer border-0 p-0 bg-transparent"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section Border Style (dashed / solid / dotted) */}
          <div className="flex flex-col gap-1">
            <Label>{message(lang, "NodePropertiesForm.borderStyle")}</Label>
            <div className="flex bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5">
              {[
                { id: 'dashed', label: message(lang, "NodePropertiesForm.dashed") },
                { id: 'solid', label: message(lang, "NodePropertiesForm.solid") },
                { id: 'dotted', label: message(lang, "NodePropertiesForm.dotted") },
              ].map((b) => {
                const currentBorder = customStyles.borderStyle ?? 'dashed';
                const active = currentBorder === b.id;
                return (
                  <button
                    key={b.id}
                    onClick={() => {
                      const s = { ...customStyles, borderStyle: b.id as 'solid' | 'dashed' | 'dotted' };
                      setCustomStyles(s);
                      preview({ cs: s });
                    }}
                    className={`flex-1 py-1 text-xs rounded-md font-semibold transition-colors leading-none ${
                      active
                        ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section Background Color & Opacity */}
          <div className="flex flex-col gap-2 p-2 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200/60 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <Label>{message(lang, "NodePropertiesForm.backgroundColor")}</Label>
              {customStyles.backgroundColor && (
                <button
                  onClick={() => {
                    const s = { ...customStyles };
                    delete s.backgroundColor;
                    setCustomStyles(s);
                    preview({ cs: s });
                  }}
                  className="text-xs text-slate-400 hover:text-rose-500 underline"
                  title={message(lang, "NodePropertiesForm.reset")}
                >
                  {message(lang, "NodePropertiesForm.reset")}
                </button>
              )}
            </div>

            {/* 4x2 Presets Grid */}
            <div className="grid grid-cols-4 gap-2">
              {THEME_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    const s = { ...customStyles, backgroundColor: c };
                    setCustomStyles(s);
                    preview({ cs: s });
                  }}
                  className={`h-5 rounded-full ${BG[c]} hover:scale-105 active:scale-95 transition-transform cursor-pointer flex items-center justify-center ${
                    customStyles.backgroundColor === c ? 'ring-2 ring-offset-1 ring-indigo-500 dark:ring-offset-slate-900 scale-105 shadow-sm' : ''
                  }`}
                  title={colorLabels[lang === 'tr' ? 'tr' : 'en'][c] || c}
                />
              ))}
            </div>

            {/* Custom Background Color Picker */}
            <div className="flex items-center justify-between pt-0.5 border-t border-slate-200/40 dark:border-slate-800/80">
              <Label>{message(lang, "NodePropertiesForm.customBackgroundColor")}</Label>
              <div className="flex items-center gap-2">
                {customStyles.backgroundColor?.startsWith('#') && (
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 font-semibold">
                    {customStyles.backgroundColor}
                  </span>
                )}
                <div
                  className={`w-5 h-5 rounded-full overflow-hidden border border-slate-300 dark:border-slate-700 shrink-0 ${
                    customStyles.backgroundColor?.startsWith('#') ? 'ring-2 ring-offset-1 ring-indigo-500 dark:ring-offset-slate-900 scale-110 shadow-sm' : 'hover:scale-105 transition-transform'
                  }`}
                  title={message(lang, "NodePropertiesForm.customBackgroundColorPicker")}
                >
                  <input
                    type="color"
                    value={customStyles.backgroundColor?.startsWith('#') ? customStyles.backgroundColor : '#1e293b'}
                    onChange={(e) => {
                      const val = e.target.value;
                      const s = { ...customStyles, backgroundColor: val };
                      setCustomStyles(s);
                      preview({ cs: s });
                    }}
                    className="w-[150%] h-[150%] -translate-x-[15%] -translate-y-[15%] cursor-pointer border-0 p-0 bg-transparent"
                  />
                </div>
              </div>
            </div>

            {/* Opacity Slider */}
            <div className="flex flex-col gap-1 pt-1 border-t border-slate-200/40 dark:border-slate-800/80">
              <div className="flex items-center justify-between">
                <Label>{message(lang, "NodePropertiesForm.backgroundOpacity")}</Label>
                <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                  {Math.round((customStyles.bgOpacity ?? 0.15) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={customStyles.bgOpacity ?? 0.15}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const s = { ...customStyles, bgOpacity: val };
                  setCustomStyles(s);
                  preview({ cs: s });
                }}
                className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-600"
              />
            </div>
          </div>

        </div>
      )}

      {canStyle && displayMode === 'default' && (
          <div className="flex flex-col gap-1">
            <Label>{message(lang, "NodePropertiesForm.orient")}</Label>
            <div className="flex bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5">
              {([0, 90] as const).map((deg) => (
                <button
                  key={deg}
                  onClick={() => { setRotation(deg); preview({ r: deg }); }}
                  className={`flex-1 flex items-center justify-center gap-1 py-1 text-xs rounded-md font-semibold transition-colors leading-none ${
                    rotation === deg
                      ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  {deg === 0 ? (
                    <svg width="11" height="11" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <rect x="1" y="4" width="12" height="6" rx="1.5" />
                    </svg>
                  ) : (
                    <svg width="11" height="11" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <rect x="4" y="1" width="6" height="12" rx="1.5" />
                    </svg>
                  )}
                  {deg === 0 ? message(lang, "NodePropertiesForm.h") : message(lang, "NodePropertiesForm.v")}
                </button>
              ))}
            </div>
          </div>
      )}

      {/* Icon-only Label Position (when displayMode === 'icon-only') */}
      {!isSection && displayMode === 'icon-only' && (
        <div className="flex flex-col gap-1 pt-1">
          <Label>{message(lang, "NodePropertiesForm.iconLabelPosition")}</Label>
          <div className="grid grid-cols-5 gap-1 bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5">
            {[
              { id: 'none', label: message(lang, "NodePropertiesForm.none2") },
              { id: 'top', label: message(lang, "NodePropertiesForm.top") },
              { id: 'bottom', label: message(lang, "NodePropertiesForm.bottom") },
              { id: 'left', label: message(lang, "NodePropertiesForm.left") },
              { id: 'right', label: message(lang, "NodePropertiesForm.right") },
            ].map((p) => {
              const currentPos = customStyles.iconLabelPosition ?? 'none';
              const active = currentPos === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    const s = { ...customStyles, iconLabelPosition: p.id as 'none' | 'top' | 'bottom' | 'left' | 'right' };
                    setCustomStyles(s);
                    preview({ cs: s });
                  }}
                  className={`py-1 text-xs rounded-md font-semibold transition-colors leading-none ${
                    active
                      ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      )}



      {/* Advanced Customization (Collapsible Devicon Selector) */}
      {!isSection && (
        <DeviconSelector
          type={type}
          customStyles={customStyles}
          setCustomStyles={setCustomStyles}
          onPreviewStyles={(nextStyles) => preview({ cs: nextStyles })}
          language={lang}
        />
      )}

      <details className="mt-1 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
        <summary className="cursor-pointer text-xs font-semibold">{appearance.advanced}</summary>
      {/* Key-Value Attributes Editor */}
      <KeyValueEditor
        properties={properties}
        onChange={(next) => { setProperties(next); preview({ props: next }); }}
        language={lang}
      />

      <ConnectionPointsEditor
        nodeId={activeNode.id}
        nodeName={name}
        handles={handles}
        connectedHandleIds={connectedHandleIds}
        language={lang}
        onChange={setHandles}
        isVertical={rotation === 90}
      />

      </details>
    </div>
  );
});
