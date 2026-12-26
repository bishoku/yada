import type { DiagramMeta } from '../../types';
import { StorageService } from '../storage';

export function isMissingFile(error: unknown) {
  return (
    (error instanceof DOMException && error.name === 'NotFoundError') ||
    /^(?:Error: )?(?:File not found(?:$|: )|No such file or directory)/i.test(String(error))
  );
}

export function safeEntry(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(id) &&
    !['__proto__', 'constructor', 'prototype', 'index'].includes(id)
  );
}

export function parseIndex(raw: string): DiagramMeta[] {
  const items = JSON.parse(raw)?.diagrams;
  if (
    !Array.isArray(items) ||
    items.some((d) => !safeEntry(d?.id) || typeof d.name !== 'string') ||
    new Set(items.map((d) => d.id.toLowerCase())).size !== items.length
  ) {
    throw new Error('Invalid diagram index');
  }
  return items;
}

export async function readIndex(path: string): Promise<DiagramMeta[]> {
  const raw = await StorageService.read_text_file(path + '/diagrams/index.json');
  return parseIndex(raw);
}

// Only opening a verified legacy project can reconstruct its missing index.
export async function openIndex(path: string, name: string, createdAt?: string) {
  try {
    return await readIndex(path);
  } catch (e) {
    if (!isMissingFile(e)) throw e;
  }
  const doc = JSON.parse(await StorageService.load_diagram(path, 'default'));
  const logical = doc?.logicalData ?? doc?.logical;
  if (!Array.isArray(logical?.nodes) || !Array.isArray(logical.edges)) throw new Error('Invalid legacy diagram');
  const diagrams = [{ id: 'default', name, updatedAt: createdAt || new Date().toISOString() }];
  try {
    return await readIndex(path);
  } catch (e) {
    if (!isMissingFile(e)) throw e;
  }
  await StorageService.save_text_file(path + '/diagrams/index.json', JSON.stringify({ diagrams }));
  return diagrams;
}

// Serialise imports from other tabs and refuse to overwrite concurrent edits.
export async function appendDiagram(path: string, name: string, logical: string, visual: string) {
  const commit = async () => {
    const file = path + '/diagrams/index.json';
    const before = await StorageService.read_text_file(file);
    const diagrams = parseIndex(before);
    const names = new Set(diagrams.map((d) => d.name));
    let title = name;
    for (let n = 1; names.has(title); n++) title = name + ' (copy ' + n + ')';
    const id = 'diagram_' + crypto.randomUUID();
    await StorageService.save_diagram(path, id, logical, visual);
    if ((await StorageService.read_text_file(file)) !== before)
      throw new Error('Workspace changed. Reload and retry.');
    diagrams.push({ id, name: title, updatedAt: new Date().toISOString() });
    await StorageService.save_text_file(file, JSON.stringify({ ...JSON.parse(before), diagrams }));
    return id;
  };
  return globalThis.navigator?.locks ? navigator.locks.request('yada-import:' + path, commit) : commit();
}
