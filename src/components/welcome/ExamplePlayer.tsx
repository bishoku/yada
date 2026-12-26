import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { Background, ReactFlow, getNodesBounds, getViewportForBounds } from '@xyflow/react';
import { BaseNode } from '../canvas/BaseNode';
import { AnimatedEdge } from '../canvas/AnimatedEdge';
import { buildRfEdgesFromState, buildRfNodesFromState } from '../canvas/hooks/useCanvasSync';
import { ShareLoader } from '../share/ShareLoader';
import { usePlaybackLoop } from '../timeline/hooks/usePlaybackLoop';
import { useExperienceCopy } from '../../i18n/useExperienceCopy';

const nodeTypes = { customNode: BaseNode };
const edgeTypes = { customEdge: AnimatedEdge };

// This entry point runs only inside the local yada-preview frame. ShareLoader
// decodes its normal #share payload without opening a workspace or starting saves.
export function ExamplePlayer() {
  const copy = useExperienceCopy();
  const canvas = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [visible, setVisible] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const visual = useAppStore(s => s.visualData);
  const logical = useAppStore(s => s.logicalData);
  const schedules = useAppStore(s => s.schedules);
  const compact = size.width <= 600;
  const nodes = useMemo(() => buildRfNodesFromState(logical, visual).map(node => {
    if (!compact) return node;
    // Enlarge the preview cards around their centres without touching the project.
    const width = 206, height = 144;
    return { ...node, width, height, position: {
      x: node.position.x + ((node.width ?? width) - width) / 2,
      y: node.position.y + ((node.height ?? height) - height) / 2,
    } };
  }), [logical, visual, compact]);
  const edges = useMemo(() => buildRfEdgesFromState(logical, visual), [logical, visual]);
  const viewport = useMemo(() => nodes.length && size.width && size.height
    ? getViewportForBounds(getNodesBounds(nodes), size.width, size.height, 0.05, 2, compact ? 0.08 : 0.18)
    : undefined, [nodes, size, compact]);
  // Hold the last caption during delivery delays instead of flashing an empty step.
  const active = useAppStore(s => s.activeSequenceIds[0] ??
    logical.sequences.filter(item => schedules[item.id]?.start <= s.currentTime).at(-1)?.id);
  const step = logical.sequences.find(item => item.id === active);
  const edge = logical.edges.find(item => item.id === step?.edgeId);
  const end = Math.max(0, ...Object.values(schedules).map(s => s.end));
  const running = playing && visible && end > 0;

  useEffect(() => {
    const el = canvas.current!;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(el);
    const resize = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    resize.observe(el);
    return () => { observer.disconnect(); resize.disconnect(); };
  }, []);
  useEffect(() => {
    const state = useAppStore.getState();
    if (running) state.resumePlayback();
    else state.pausePlayback();
  }, [running]);
  usePlaybackLoop(running, end + 500, true);

  return <div className="yada-example-player">
    <ShareLoader />
    <div className="yada-example-canvas" ref={canvas} inert>
      {viewport && <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        viewport={viewport} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false}
        nodesDraggable={false} nodesConnectable={false} panOnDrag={false} zoomOnScroll={false}
        preventScrolling={false} proOptions={{ hideAttribution: true }}>
        <Background gap={28} />
      </ReactFlow>}
    </div>
    <div className="yada-example-transport">
      <button type="button" disabled={!end} onClick={() => setPlaying(value => !value)}
        aria-label={playing ? copy.pauseExample : copy.playExample}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <span>{step && edge ? edge.protocol : copy.exampleCaption}</span>
      <span className="ml-auto tabular-nums">{step?.stepNumber ?? '–'} / {logical.sequences.length}</span>
    </div>
  </div>;
}
