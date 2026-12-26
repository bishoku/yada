import archivedProject from './fixtures/request-flow.dproj.base64?raw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { importWorkspace } from './workspaceZip';
import { StorageService } from '../services/storage';
import { createStarterDiagram } from '../features/onboarding/starterDiagram';

afterEach(() => vi.restoreAllMocks());
describe('project archive compatibility', () => {
  it.each(['logicalData', 'logical'])('opens %s envelope without changing content or round trips', async key => {
    vi.spyOn(StorageService,'get_global_components_dir').mockResolvedValue('virtual://components');
    const sample = createStarterDiagram('tr');
    const document = {[key]:sample.logicalData,[key==='logical'?'visual':'visualData']:sample.visualData};
    const zip = new JSZip().file('workspace.json',JSON.stringify({name:'İstek',description:'Eski proje'})).file('diagram.json',JSON.stringify(document));
    const save = vi.fn(async (_path: string, _id: string, _logical: string, _visual: string) => {});
    const workspace={id:'import',path:'virtual://import',name:'İstek',description:'',createdAt:'',lastAccessed:''};
    await importWorkspace(await zip.generateAsync({type:'uint8array'}),async () => workspace,save,async () => ({}),'en');
    expect(JSON.parse(save.mock.calls[0][2])).toEqual(sample.logicalData);
    expect(JSON.parse(save.mock.calls[0][3])).toEqual(sample.visualData);
  });
  it('rejects a broken archive before any workspace or component write', async () => {
    const zip=new JSZip().file('workspace.json','{"name":"broken"}').file('diagram.json','{');
    const create=vi.fn(), save=vi.fn(), components=vi.spyOn(StorageService,'save_text_file');
    await expect(importWorkspace(await zip.generateAsync({type:'uint8array'}),create,save,async()=>({}),'tr')).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled();expect(components).not.toHaveBeenCalled();
  });
  it('reimports the archive downloaded from the production UI', async () => {
    vi.spyOn(StorageService,'get_global_components_dir').mockResolvedValue('virtual://components');
    const save=vi.fn(async (_path:string,_id:string,_logical:string,_visual:string)=>{});
    const workspace={id:'roundtrip',path:'virtual://roundtrip',name:'İstek',description:'',createdAt:'',lastAccessed:''};
    await importWorkspace(Uint8Array.from(atob(archivedProject.trim()),char=>char.charCodeAt(0)),async()=>workspace,save,async()=>({}),'tr');
    const logical=JSON.parse(save.mock.calls[0][2]);
    expect(logical.nodes.map((node:{name:string})=>node.name)).toEqual(['İstemci','API servisi','Veritabanı']);
    expect(logical.edges).toHaveLength(2);expect(logical.sequences).toHaveLength(2);
    expect(logical.sequences.every((step:{isRoundTrip:boolean})=>step.isRoundTrip)).toBe(true);
    expect(JSON.parse(save.mock.calls[0][3]).timelines['starter-step-1'].duration).toBe(1200);
  });

});

it('round trips every indexed diagram and remaps a copied component in all documents',async()=>{
  const {buildWorkspaceArchive}=await import('./workspaceZip');
  const ws={id:'test',name:'Example',path:'virtual://test',createdAt:'',lastAccessed:'',description:''};
  const diagrams=[{id:'second',name:'Second',updatedAt:'today'},{id:'default',name:'Main',updatedAt:'yesterday'}];
  vi.spyOn(StorageService,'read_text_file').mockImplementation(async path=>path.endsWith('index.json')?
    JSON.stringify({diagrams}):JSON.stringify({componentId:'custom-comp-test',name:'custom'}));
  vi.spyOn(StorageService,'load_diagram').mockImplementation(async(_,id)=>{
    const data=createStarterDiagram('en');
    data.logicalData.nodes[0].type='custom-comp-test';
    data.logicalData.nodes[0].name=id!;
    return JSON.stringify(data);
  });
  vi.spyOn(StorageService,'get_global_components_dir').mockResolvedValue('virtual://components');
  const zip=await buildWorkspaceArchive(ws);
  expect(JSON.parse(await zip.file('diagram.json')!.async('string')).logicalData.nodes[0].name).toBe('default');
  expect(zip.file('components/custom-comp-test.json')).toBeTruthy();
  const writes=vi.spyOn(StorageService,'save_text_file').mockResolvedValue();
  const saved=vi.fn(async(_path:string,_id:string,_logical:string,_visual:string)=>{});
  await importWorkspace(await zip.generateAsync({type:'uint8array'}),async()=>ws,saved,async()=>({'custom-comp-test':'copy'}),'en');
  expect(saved.mock.calls.map(c=>c[1])).toEqual(['second','default']);
  const mapped=saved.mock.calls.map(c=>JSON.parse(c[2]).nodes[0].type);
  expect(mapped[0]).not.toBe('custom-comp-test');
  expect(mapped[0]).toBe(mapped[1]);
  expect(JSON.parse(writes.mock.calls[0][1]).diagrams).toEqual(diagrams);
  expect(JSON.parse(writes.mock.calls[1][1]).componentId).toBe(mapped[0]);
});

it('validates all indexed files before writing anything',async()=>{
  const zip=new JSZip().file('workspace.json','{"name":"Example"}').file('diagram.json',JSON.stringify(createStarterDiagram('en')))
   .file('diagrams/index.json','{"diagrams":[{"id":"lost","name":"Missing"}]}');
  const create=vi.fn(),save=vi.fn();
  await expect(importWorkspace(await zip.generateAsync({type:'uint8array'}),create,save,async()=>({}),'en')).rejects.toThrow();
  expect(create).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});
