import type { YadaDiagramData } from 'yada-preview';

/** A new portable file, without touching the gallery or any saved workspace. */
export async function projectBlob(data: YadaDiagramData, title: string) {
  const { default: JSZip } = await import('jszip');
  const archive = new JSZip();
  archive.file('workspace.json', JSON.stringify({ name: title, description: 'Customized YADA showcase example', path: 'virtual://showcase/copy', lastModified: new Date().toISOString() }));
  archive.file('diagram.json', JSON.stringify({ schemaVersion: 2, logicalData: data.logicalData, visualData: data.visualData }));
  return archive.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
