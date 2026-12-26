import { encodeMermaidText } from '../utils/mermaidText';
import { parseMermaidSequence } from './mermaidAdapter';
import type { ImportFilter } from './types';

const label = (s: string) => encodeMermaidText(s.replace(/^"|"$/g, '').replace(/\\n/g, '\n'));
const declaration =
  /^(create\s+)?(participant|actor|database|queue|boundary|control|entity|collections)\s+("[^"]+"|[\p{L}\p{N}_.$-]+)(?:\s+as\s+("[^"]+"|[\p{L}\p{N}_.$-]+))?(?:\s+#[\w]+)?$/iu;
const message =
  /^("[^"]+"|[\p{L}\p{N}_.$-]+?)\s*(--?>>?|<<?--?)\s*("[^"]+"|[\p{L}\p{N}_.$-]+?)\s*(\+\+|--)?\s*(?::\s*(.*))?$/u;

// Translate the supported statements locally, keeping one output line per input line
// so the preview can point back to unsupported PlantUML statements.
export function plantSequence(raw: string, options: ImportFilter = {}) {
  const tr = options.language === 'tr';
  const aliases = new Map<string, string>();
  const declared = new Set<string>();
  const name = (s: string) => {
    const key = s.replace(/^"|"$/g, '');
    if (!aliases.has(key)) aliases.set(key, 'plant' + aliases.size);
    return aliases.get(key)!;
  };
  const blocks: string[] = [];
  const source = raw.split(/\r?\n/);
  let comment = false;
  const lines = source.map((line, i) => {
    const text = line.trim();
    if (comment || text.startsWith("/'")) {
      comment = !text.includes("'/");
      return '';
    }
    if (!text || /^(@startuml\b|@enduml\b|')/i.test(text)) return '';
    if (text.startsWith('!'))
      throw new Error(
        (tr ? 'Makrolar ve harici dosyalar desteklenmiyor. Satır ' : 'Macros and includes are disabled. Line ') +
          (i + 1)
      );
    const decl = text.match(declaration);
    if (decl) {
      const [, create, type, first, second] = decl;
      const reverse = second?.startsWith('"');
      const alias = name(reverse ? first : second || first);
      declared.add(alias);
      const kind = type.toLowerCase();
      const config = ['actor', 'participant'].includes(kind) ? '' : '@' + JSON.stringify({ type: kind });
      return (
        (create ? 'create ' : '') +
        (kind === 'actor' ? 'actor ' : 'participant ') +
        alias +
        config +
        ' as ' +
        label(reverse ? second : first)
      );
    }
    const msg = text.match(message);
    if (msg) {
      const reverse = msg[2].startsWith('<');
      const dashed = msg[2].includes('--');
      const async = />>|<</.test(msg[2]);
      const arrow = (dashed ? '--' : '-') + (async ? ')' : '>>');
      return (
        name(msg[reverse ? 3 : 1]) +
        arrow +
        (msg[4]?.[0] || '') +
        name(msg[reverse ? 1 : 3]) +
        ': ' +
        label(msg[5] || '')
      );
    }
    const action = text.match(/^(activate|deactivate|destroy|create)\s+("[^"]+"|\S+)$/i);
    if (action) {
      const op = action[1].toLowerCase();
      return (op === 'create' ? 'create participant' : op) + ' ' + name(action[2]);
    }
    const note = text.match(/^note\s+(left of|right of|over)\s+([^:]+):\s*(.*)$/i);
    if (note)
      return (
        'Note ' +
        note[1] +
        ' ' +
        note[2]
          .split(',')
          .map((k) => name(k.trim()))
          .join(',') +
        ': ' +
        label(note[3])
      );
    const block = text.match(
      /^(alt|opt|loop|par|critical|break|box|group|else|and|end|title|autonumber)(?:\s+(.*))?$/i
    );
    if (block) {
      let op = block[1].toLowerCase();
      if (op === 'end') {
        blocks.pop();
        return 'end';
      }
      if (op === 'else' && blocks.at(-1) === 'par') op = 'and';
      if (!['title', 'autonumber', 'else', 'and'].includes(op)) blocks.push(op);
      if (op === 'group') return 'rect rgb(235, 240, 250)';
      return op + ' ' + label(block[2] ?? '');
    }
    return 'unsupported';
  });
  if (!aliases.size)
    throw new Error(tr ? 'PlantUML sıralama diyagramı bulunamadı.' : 'No PlantUML sequence diagram found.');
  const result = parseMermaidSequence(lines.join('\n'), options);
  const implicit = new Map([...aliases].filter(([, id]) => !declared.has(id)).map(([key, id]) => [id, key]));
  for (const node of result.logicalData.nodes) {
    if (node.type !== 'section' && implicit.has(node.name)) node.name = implicit.get(node.name)!;
  }
  for (const item of result.diagnostics ?? []) {
    if (item.code === 'unsupportedStatement') item.source = source[item.line - 1].trim();
  }
  return result;
}
