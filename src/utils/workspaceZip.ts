import { parseIndex, readIndex, safeEntry, isMissingFile } from '../services/storage/diagramIndex';
import { message } from '../i18n/messages';
import JSZip from 'jszip';
import { StorageService, isTauri } from '../services/storage';
import { WorkspaceMeta } from '../types';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';

// ─── Default handle IDs that every node has when no custom handles are set ─────



function parseHandleId(id: string): { side: string; offset: number } | null {
  const parts = id.split(':');
  if (parts.length !== 2) return null;
  const offset = Number(parts[1]);
  if (isNaN(offset) || offset < 0 || offset > 100) return null;
  return { side: parts[0], offset };
}



/**
 * Full repair that requires both logicalData and visualData.
 * This is the version called during import.
 *
 * Repairs applied:
 * 1. Missing handles: injects handle IDs referenced in layoutEdges but absent
 *    from the corresponding node's handles array.
 * 2. Absolute child coordinates: child nodes (with parentId) that accidentally
 *    use absolute canvas coordinates are converted to section-relative coordinates.
 */
export function repairDiagram(
  logicalData: any,
  visualData: any
): { logicalData: any; visualData: any; repairs: string[] } {
  const repairs: string[] = [];
  if (!visualData || !logicalData) return { logicalData, visualData, repairs };

  const layoutNodes: Record<string, any> = { ...(visualData.layoutNodes ?? {}) };
  const edges: any[] = logicalData.edges ?? [];
  const nodes: any[] = logicalData.nodes ?? [];
  const layoutEdges: Record<string, any> = visualData.layoutEdges ?? {};

  // ── Repair 1: Missing handles ────────────────────────────────────────────
  const requiredHandles = new Map<string, Set<string>>();
  const need = (nodeId: string, handleId: string) => {
    if (!nodeId || !handleId) return;
    if (!requiredHandles.has(nodeId)) requiredHandles.set(nodeId, new Set());
    requiredHandles.get(nodeId)!.add(handleId);
  };

  for (const le of edges) {
    const ve = layoutEdges[le.id];
    if (!ve) continue;
    if (ve.sourceHandle) need(le.sourceId, ve.sourceHandle);
    if (ve.targetHandle) need(le.targetId, ve.targetHandle);
  }

  for (const [nodeId, handleIds] of requiredHandles.entries()) {
    const vn = layoutNodes[nodeId];
    if (!vn) continue;

    const existingHandles: any[] = vn.handles && vn.handles.length > 0
      ? [...vn.handles]
      : [
          { id: 'top:50',    side: 'top',    offset: 50 },
          { id: 'right:50',  side: 'right',  offset: 50 },
          { id: 'bottom:50', side: 'bottom', offset: 50 },
          { id: 'left:50',   side: 'left',   offset: 50 },
        ];

    const existingIds = new Set(existingHandles.map((h: any) => h.id));
    let changed = false;

    for (const hid of handleIds) {
      if (existingIds.has(hid)) continue;
      const parsed = parseHandleId(hid);
      if (!parsed) continue;
      existingHandles.push({ id: hid, side: parsed.side, offset: parsed.offset });
      existingIds.add(hid);
      changed = true;
      repairs.push(`Node '${nodeId}': added missing handle '${hid}'`);
    }

    if (changed) {
      layoutNodes[nodeId] = { ...vn, handles: existingHandles };
    }
  }

  // ── Repair 2: Absolute → relative child coordinates ──────────────────────
  // React Flow requires parentId child nodes to use coordinates relative to
  // their parent section. If absolute canvas coords are provided, children
  // stack up near (0,0) inside the section.
  //
  // Heuristic: A child uses absolute coordinates when BOTH:
  //   (a) Its (x,y) falls outside the section's dimensions as relative coords.
  //   (b) After subtracting section (x,y), the result falls inside the section.

  const sectionMap: Record<string, any> = {};
  for (const ln of nodes) {
    if (ln.type === 'section') {
      const vn = layoutNodes[ln.id];
      if (vn) sectionMap[ln.id] = vn;
    }
  }

  for (const ln of nodes) {
    const parentId = ln.parentId;
    if (!parentId || !sectionMap[parentId]) continue;

    const vn = layoutNodes[ln.id];
    if (!vn) continue;

    const section = sectionMap[parentId];
    const sx = section.x ?? 0;
    const sy = section.y ?? 0;
    const sw = section.width ?? 9999;
    const sh = section.height ?? 9999;
    const nx = vn.x ?? 0;
    const ny = vn.y ?? 0;
    const nw = vn.width ?? 224;
    const nh = vn.height ?? 52;

    const outsideAsRelative = nx > sw || ny > sh || nx < -nw || ny < -nh;
    const relX = nx - sx;
    const relY = ny - sy;
    const insideAfterConversion = relX >= 0 && relY >= 0 && relX < sw && relY < sh;

    if (outsideAsRelative && insideAfterConversion) {
      layoutNodes[ln.id] = { ...vn, x: relX, y: relY };
      repairs.push(
        `Node '${ln.id}': converted absolute (${nx},${ny}) → section-relative (${relX},${relY}) within '${parentId}'`
      );
    }
  }

  // ── Repair 3: Orphaned annotations → synthesise missing sticky_note nodes ─
  // A sticky note requires three entries:
  //   (a) logicalData.nodes[type=sticky_note]
  //   (b) visualData.layoutNodes[id]   — position + size
  //   (c) visualData.annotations[id]  — content + style
  //
  // If an annotation exists but (a) or (b) are missing, synthesise them.

  const annotations: Record<string, any> = visualData.annotations ?? {};

  // Remove any legacy pseudo-logical sticky_note entries from nodes
  const repairedNodes = nodes.filter((n: any) => n.type !== 'sticky_note' && n.properties?._visualOnly !== true);
  if (repairedNodes.length !== nodes.length) {
    repairs.push(`Cleaned up ${nodes.length - repairedNodes.length} legacy sticky_note entries from logicalData.nodes`);
  }

  for (const [noteId, annotation] of Object.entries(annotations)) {
    if (!annotation || typeof annotation !== 'object') continue;

    // Missing layoutNode (position/size)
    if (!layoutNodes[noteId]) {
      // Place in a safe default position; the user can move it after import
      layoutNodes[noteId] = {
        id: noteId,
        x: 50,
        y: 50,
        width: 280,
        height: 160,
      };
      repairs.push(`Annotation '${noteId}': synthesised missing layoutNodes entry at (50, 50)`);
    }
  }

  const repairedLogical = repairedNodes.length !== nodes.length
    ? { ...logicalData, nodes: repairedNodes }
    : logicalData;

  const repairedVisual = repairs.length > 0
    ? { ...visualData, layoutNodes, annotations }
    : visualData;

  return { logicalData: repairedLogical, visualData: repairedVisual, repairs };
}



export interface ImportConflict {
  compId: string;
  name: string;
  fileContent: string;
}

export type ConflictResolution = 'overwrite' | 'copy' | 'skip';

// Keep diagram.json for old readers. The index is authoritative for new readers.
export async function buildWorkspaceArchive(workspace: WorkspaceMeta) {
  const zip = new JSZip();
  const entries = await readIndex(workspace.path).catch(error => {
    if (!isMissingFile(error)) throw error;
    return [{ id: 'default', name: workspace.name, updatedAt: workspace.createdAt }];
  });
  if (!entries.length) throw new Error('No diagrams to export');
  const components = new Set<string>();
  zip.file('workspace.json', JSON.stringify(workspace));
  zip.file('diagrams/index.json', JSON.stringify({ diagrams: entries }));
  const primary = entries.find(d => d.id === 'default') ?? entries[0];
  for (const entry of entries) {
    const json = await StorageService.load_diagram(workspace.path, entry.id);
    const diagram = JSON.parse(json);
    for (const node of (diagram.logicalData ?? diagram.logical).nodes) {
      if (node.type?.startsWith('custom-comp-') && safeEntry(node.type)) components.add(node.type);
    }
    zip.file('diagrams/' + entry.id + '.json', json);
    if (entry === primary) zip.file('diagram.json', json);
  }
  if (components.size) {
    const dir = await StorageService.get_global_components_dir();
    for (const id of components) {
      const content = await StorageService.read_text_file(dir + '/' + id + '.json');
      zip.file('components/' + id + '.json', content);
    }
  }
  return zip;
}

export const exportWorkspace = async (workspace: WorkspaceMeta, language: 'tr' | 'en'): Promise<void> => {
  try {
    const zip = await buildWorkspaceArchive(workspace);
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const defaultName = `${workspace.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.dproj`;

    // 5. Save the file
    if (isTauri()) {
      const savePath = await save({
        title: message(language, "workspaceZip.saveProject"),
        defaultPath: defaultName,
        filters: [{ name: 'YADA Project', extensions: ['dproj'] }]
      });

      if (!savePath) return;

      const buffer = await zipBlob.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      await writeFile(savePath, bytes);
    } else {
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultName;
      a.click();
      URL.revokeObjectURL(url);
    }
  } catch (err) {
    console.error('Failed to export workspace:', err);
    throw err;
  }
};

/**
 * Imports a workspace and resolves custom component conflicts.
 */
export const importWorkspace = async (
  zipData: ArrayBuffer | Uint8Array,
  createWorkspaceFn: (name: string, description: string) => Promise<WorkspaceMeta>,
  saveDiagramFn: (path: string, diagramId: string, logicalJson: string, visualJson: string) => Promise<void>,
  resolveConflictsFn: (conflicts: ImportConflict[]) => Promise<Record<string, ConflictResolution>>,
  language: 'tr' | 'en'
): Promise<WorkspaceMeta> => {
  try {
    const zip = await JSZip.loadAsync(zipData);
    const workspaceFile = zip.file('workspace.json');
    const diagramFile = zip.file('diagram.json');

    if (!workspaceFile || !diagramFile) {
      throw new Error(
        message(language, "workspaceZip.invalidProjectFileMissingWorkspaceJsonOr")
      );
    }

    const originalMeta = JSON.parse(await workspaceFile.async('string'));
    const index = zip.file('diagrams/index.json');
    const entries = index ? parseIndex(await index.async('string')) : [{ id: 'default', name: originalMeta?.name }];
    const invalid = () => new Error(message(language, 'workspaceZip.invalidProjectFileMissingWorkspaceJsonOr'));
    if (!entries.length || typeof originalMeta?.name !== 'string') throw invalid();
    const prepared = [];
    for (const entry of entries) {
      const file = index ? zip.file('diagrams/' + entry.id + '.json') : diagramFile;
      if (!file) throw invalid();
      const doc = JSON.parse(await file.async('string'));
      const logical = doc.logicalData ?? doc.logical;
      if (!Array.isArray(logical?.nodes) || !Array.isArray(logical.edges)) throw invalid();
      prepared.push({ id: entry.id, ...repairDiagram({ ...logical, sequences: logical.sequences ?? [] }, doc.visualData ?? doc.visual ?? {}) });
    }

    // 1. Check custom component conflicts
    const conflicts: ImportConflict[] = [];
    const componentsDir = await StorageService.get_global_components_dir();
    const files = new Map<string, string>();
    const originals = new Map<string, string>();
    for (const file of Object.values(zip.files)) {
      if (file.dir || !file.name.startsWith('components/') || !file.name.endsWith('.json')) continue;
      const id = file.name.slice('components/'.length, -5);
      if (!safeEntry(id)) throw invalid();
      const content = await file.async('string');
      const component = JSON.parse(content);
      if (!component || typeof component !== 'object' || Array.isArray(component)) throw invalid();
      files.set(id, content);
      try {
        const previous = await StorageService.read_text_file(componentsDir + '/' + id + '.json');
        originals.set(id, previous);
        conflicts.push({ compId: id, name: component.name || id, fileContent: content });
      } catch (error) {
        if (!isMissingFile(error)) throw error;
      }
    }
    const resolutions = conflicts.length ? await resolveConflictsFn(conflicts) : {};
    for (const { compId, fileContent } of conflicts) {
      if (resolutions[compId] === 'overwrite') continue;
      files.delete(compId);
      if (resolutions[compId] !== 'copy') continue;
      const id = 'custom-comp-' + crypto.randomUUID();
      const copy = JSON.parse(fileContent);
      copy.componentId = id;
      copy.name += ' (' + message(language, 'workspaceZip.imported') + ')';
      files.set(id, JSON.stringify(copy));
      for (const { logicalData } of prepared) {
        for (const node of logicalData.nodes) if (node.type === compId) node.type = id;
      }
    }

    const newName = originalMeta.name + ' (' + message(language, 'workspaceZip.imported2') + ')';
    const newWs = await createWorkspaceFn(newName, originalMeta.description || '');
    const written: string[] = [];
    try {
      for (const doc of prepared) {
        await saveDiagramFn(newWs.path, doc.id, JSON.stringify(doc.logicalData), JSON.stringify(doc.visualData));
      }
      if (index) await StorageService.save_text_file(newWs.path + '/diagrams/index.json', JSON.stringify({ diagrams: entries }));
      for (const [id, content] of files) {
        const path = componentsDir + '/' + id + '.json';
        await StorageService.save_text_file(path, content);
        written.push(id);
      }
    } catch (error) {
      for (const id of written.reverse()) {
        const path = componentsDir + '/' + id + '.json';
        const previous = originals.get(id);
        await (previous === undefined ? StorageService.delete_file(path) : StorageService.save_text_file(path, previous)).catch(console.error);
      }
      throw error;
    }
    return newWs;
  } catch (err) {
    console.error('Failed to import workspace:', err);
    throw err;
  }
};
