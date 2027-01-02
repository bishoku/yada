// Development-only asset authoring page. Not a production Vite input.
import { examples } from '../src/features/showcase/catalog';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ReactFlow, Background, getNodesBounds, getViewportForBounds } from '@xyflow/react';
import { BaseNode } from '../src/components/canvas/BaseNode';
import { SectionNode } from '../src/components/canvas/SectionNode';
import { StickyNoteNode } from '../src/components/canvas/StickyNoteNode';
import { AnimatedEdge } from '../src/components/canvas/AnimatedEdge';
import { buildRfNodesFromState, buildRfEdgesFromState } from '../src/components/canvas/hooks/useCanvasSync';
import { useAppStore } from '../src/store/useAppStore';
import { generatePngDataUrl } from '../src/utils/exportMedia';
import { prepareDocumentIcons } from '../src/utils/captureAssets';
import '../src/index.css';
import '@xyflow/react/dist/style.css';
const nodeTypes = { customNode:BaseNode, sectionNode:SectionNode, stickyNoteNode:StickyNoteNode };
const edgeTypes = { customEdge:AnimatedEdge };
function Assets() {
 const [id,setId]=useState('checkout');
 const [ready,setReady]=useState(false);
 const [message,setMessage]=useState('');
 const [download,setDownload]=useState('');
 const logical=useAppStore(s=>s.logicalData),visual=useAppStore(s=>s.visualData);
 const nodes=buildRfNodesFromState(logical,visual),edges=buildRfEdgesFromState(logical,visual);
 const viewport=getViewportForBounds(getNodesBounds(nodes),1200,650,0.05,2,0.12);
 useEffect(()=>{
  setReady(false);setDownload('');setMessage('Loading');
  fetch(`/showcase/${id}.json`).then(r=>r.json()).then(async data=>{
   useAppStore.getState().loadSharedDiagram(data.logicalData,data.visualData);
   useAppStore.setState({language:'en',theme:'light',currentTime:0,isPlaying:false});
   await prepareDocumentIcons();setReady(true);setMessage('Ready');
  }).catch(err=>setMessage(String(err)));
 },[id]);
 return <><div style={{padding:15,display:'flex',gap:15}}><select aria-label="Example" value={id} onChange={e=>setId(e.target.value)}>{examples.map(example=>example.id).map(key=><option key={key}>{key}</option>)}</select><button disabled={!ready} onClick={async()=>{
  try {setMessage('Rendering');await prepareDocumentIcons();const uri=await generatePngDataUrl('.react-flow',true,'viewport');setDownload(uri);setMessage('PNG ready to download');}catch(err){setMessage(String(err));}
 }}>Export PNG</button><span role="status">{message}</span>{download&&<a href={download} download={`${id}.png`}>Download rendered PNG</a>}</div>
 <div style={{width:1200,height:650,background:'#f8fafc'}}>{ready&&<ReactFlow key={id} nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} viewport={viewport} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} proOptions={{hideAttribution:true}}><Background gap={28}/></ReactFlow>}</div></>;
}
createRoot(document.getElementById('root')!).render(<Assets/>);
