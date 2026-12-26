import type { NodeDisplayMode, NodeAppearance, VisualNode } from '../../types';

export const modes = ['default', 'card', 'icon-only'] as const;
export const cardSize = { width: 120, height: 108 };
export const modeSize = {
  default: { width: 224, height: 52 },
  card: cardSize,
  'icon-only': { width: 120, height: 96 },
};
export const appearanceCopy = {
  en: { default: 'Detail', card: 'Card', 'icon-only': 'Icon', display: 'Appearance', surface: 'Surface',
    neutral: 'Neutral', outline: 'Outline', filled: 'Filled', copy: 'Copy style', paste: 'Paste style',
    newNodes: 'New components', advanced: 'Advanced settings' },
  tr: { default: 'Detay', card: 'Kart', 'icon-only': 'İkon', display: 'Görünüm', surface: 'Yüzey',
    neutral: 'Nötr', outline: 'Çerçeve', filled: 'Dolgulu', copy: 'Stili kopyala', paste: 'Stili yapıştır',
    newNodes: 'Yeni bileşenler', advanced: 'Gelişmiş ayarlar' },
};

export function supportsAppearance(type: string) {
  return !['section', 'freeform', 'sticky_note'].includes(type);
}

export function dropSize(type: string, mode: NodeDisplayMode = 'default') {
  if (type === 'section') return { width: 400, height: 300 };
  if (type === 'sticky_note') return { width: 220, height: 160 };
  if (type === 'freeform') return { width: 320, height: 220 };
  return modeSize[mode] ?? modeSize.default;
}

// Explicit mode changes keep the centre fixed. Loading or editing an existing
// node never normalises its custom dimensions.
export function appearanceBounds(node: VisualNode, mode: NodeDisplayMode, rotation: number, origin?: VisualNode) {
  const before = node.displayMode ?? 'default';
  const fallback = before === 'card' ? cardSize : modeSize.default;
  const w = node.width ?? fallback.width;
  const h = node.height ?? fallback.height;
  if (origin && (origin.displayMode ?? 'default') === mode && (origin.rotation ?? 0) === rotation
    && (before !== mode || (node.rotation ?? 0) !== rotation)) {
    return { x: origin.x, y: origin.y, width: origin.width, height: origin.height };
  }
  if (mode === before) {
    return (node.rotation ?? 0) !== rotation ? { width: h, height: w } : {};
  }
  const size = modeSize[mode];
  const width = rotation === 90 ? size.height : size.width;
  const height = rotation === 90 ? size.width : size.height;
  return { width, height, x: node.x + (w - width) / 2, y: node.y + (h - height) / 2 };
}

export function readAppearance(node: VisualNode): NodeAppearance {
  const { backgroundColor, borderColor, borderStyle, borderRadius, borderOnly, iconColor, iconLabelPosition } = node.customStyles ?? {};
  return { displayMode: node.displayMode ?? 'default', rotation: node.rotation ?? 0, theme: node.theme ?? 'white',
    customStyles: { backgroundColor, borderColor, borderStyle, borderRadius, borderOnly, iconColor, iconLabelPosition } };
}

export function applyAppearance(node: VisualNode, value: NodeDisplayMode | NodeAppearance): Partial<VisualNode> {
  const mode = typeof value === 'string' ? value : value.displayMode;
  const rotation = typeof value === 'string' ? 0 : value.rotation;
  const customStyles = { ...node.customStyles };
  if (typeof value !== 'string') Object.assign(customStyles, value.customStyles);
  else if (mode === 'card' && node.displayMode !== 'card') delete customStyles.borderOnly;
  return { ...appearanceBounds(node, mode, rotation), displayMode: mode, rotation, customStyles,
    ...(typeof value === 'string' ? {} : { theme: value.theme }) };
}
