import { arrowReference, endpointArrowAngles, reconnectCenter } from './utils/edgePresentation';
import { useEdgeLabelPlacement } from './hooks/useEdgeLabelPlacement';
import { getEdgeTopology } from './hooks/edgeTopology';
import { useTranslation } from '../../i18n/useTranslation';
import React, { useRef, memo, useMemo, useState, useEffect, useLayoutEffect } from 'react';
import {
  EdgeProps,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  Position,
} from '@xyflow/react';
import { useAppStore } from '../../store/useAppStore';
import { useEdgeAnimation } from './hooks';
import { AnimationParticle } from './ParticleSvg';
import { resolveParticleType } from '../../config/particles';
import { getThemeEdgeColors } from '../../utils/themeUtils';
import { getWaypointPath, getSplineWaypointPath } from './utils/waypointRouting';
import { useWaypointInteraction } from './hooks/useWaypointInteraction';
import { InlineEdgeEditor } from './InlineEdgeEditor';
import { EdgeArrowType, EdgeConnectionType, EdgeGlowIntensity, EdgeLineStyle } from '../../types';
import { getRoughCustomPath } from './utils/roughGenerators';

interface ParallelBezierParams {
  sourceX: number;
  sourceY: number;
  sourcePosition: string;
  targetX: number;
  targetY: number;
  targetPosition: string;
  offset: number;
}

function getParallelBezierPath({
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  offset,
}: ParallelBezierParams): [string, number, number] {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;

  const nx = -dy / len;
  const ny = dx / len;

  let c1x = sourceX;
  let c1y = sourceY;
  let c2x = targetX;
  let c2y = targetY;

  const controlOffset = Math.max(30, len * 0.3);

  if (sourcePosition === 'left') c1x -= controlOffset;
  else if (sourcePosition === 'right') c1x += controlOffset;
  else if (sourcePosition === 'top') c1y -= controlOffset;
  else if (sourcePosition === 'bottom') c1y += controlOffset;

  if (targetPosition === 'left') c2x -= controlOffset;
  else if (targetPosition === 'right') c2x += controlOffset;
  else if (targetPosition === 'top') c2y -= controlOffset;
  else if (targetPosition === 'bottom') c2y += controlOffset;

  c1x += nx * offset;
  c1y += ny * offset;
  c2x += nx * offset;
  c2y += ny * offset;

  const path = `M ${sourceX},${sourceY} C ${c1x},${c1y} ${c2x},${c2y} ${targetX},${targetY}`;

  const labelX = 0.125 * sourceX + 0.375 * c1x + 0.375 * c2x + 0.125 * targetX;
  const labelY = 0.125 * sourceY + 0.375 * c1y + 0.375 * c2y + 0.125 * targetY;

  return [path, labelX, labelY];
}

/**
 * Generates a prominent loop path for self-referencing edges (source === target).
 */
function getSelfLoopPath(
  sourceX: number,
  sourceY: number,
  sourcePosition: string,
  targetX: number,
  targetY: number,
  targetPosition: string,
  siblingIndex: number,
  _siblingCount: number,
): [string, number, number] {
  const baseRadius = 70;
  const siblingStep = 35;
  const radius = baseRadius + siblingIndex * siblingStep;

  const srcSide = sourcePosition as string;
  const tgtSide = targetPosition as string;

  if (srcSide === tgtSide) {
    const gap = 20;
    let sx = sourceX, sy = sourceY, tx = targetX, ty = targetY;
    let c1x: number, c1y: number, c2x: number, c2y: number;

    switch (srcSide) {
      case 'top':
        sx = sourceX - gap; sy = sourceY;
        tx = targetX + gap; ty = targetY;
        c1x = sx - radius * 0.5; c1y = sy - radius;
        c2x = tx + radius * 0.5; c2y = ty - radius;
        break;
      case 'bottom':
        sx = sourceX - gap; sy = sourceY;
        tx = targetX + gap; ty = targetY;
        c1x = sx - radius * 0.5; c1y = sy + radius;
        c2x = tx + radius * 0.5; c2y = ty + radius;
        break;
      case 'left':
        sx = sourceX; sy = sourceY - gap;
        tx = targetX; ty = targetY + gap;
        c1x = sx - radius; c1y = sy - radius * 0.5;
        c2x = tx - radius; c2y = ty + radius * 0.5;
        break;
      case 'right':
      default:
        sx = sourceX; sy = sourceY - gap;
        tx = targetX; ty = targetY + gap;
        c1x = sx + radius; c1y = sy - radius * 0.5;
        c2x = tx + radius; c2y = ty + radius * 0.5;
        break;
    }

    const path = `M ${sx},${sy} C ${c1x},${c1y} ${c2x},${c2y} ${tx},${ty}`;
    const labelX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
    const labelY = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ty;
    return [path, labelX, labelY];
  }

  let c1x = sourceX, c1y = sourceY;
  let c2x = targetX, c2y = targetY;

  switch (srcSide) {
    case 'top':    c1y -= radius; break;
    case 'bottom': c1y += radius; break;
    case 'left':   c1x -= radius; break;
    case 'right':  c1x += radius; break;
  }

  switch (tgtSide) {
    case 'top':    c2y -= radius; break;
    case 'bottom': c2y += radius; break;
    case 'left':   c2x -= radius; break;
    case 'right':  c2x += radius; break;
  }

  const path = `M ${sourceX},${sourceY} C ${c1x},${c1y} ${c2x},${c2y} ${targetX},${targetY}`;
  const labelX = 0.125 * sourceX + 0.375 * c1x + 0.375 * c2x + 0.125 * targetX;
  const labelY = 0.125 * sourceY + 0.375 * c1y + 0.375 * c2y + 0.125 * targetY;
  return [path, labelX, labelY];
}

/** Helper to render SVG marker shapes */
function renderMarkerShape(type: EdgeArrowType, color: string, isStart = false) {
  if (type === 'none') return null;

  switch (type) {
    case 'triangle':
      return isStart
        ? <path d="M8,0 L8,6 L0,3 z" fill={color} />
        : <path d="M0,0 L0,6 L8,3 z" fill={color} />;
    case 'open':
      return isStart
        ? <path d="M8,0 L0,3 L8,6" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        : <path d="M0,0 L8,3 L0,6" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />;
    case 'diamond':
      return <path d="M0,3 L4,0 L8,3 L4,6 z" fill={color} stroke={color} strokeWidth="0.5" />;
    case 'circle':
      return <circle cx="4" cy="3" r="2.8" fill={color} stroke={color} strokeWidth="0.5" />;
    default:
      return null;
  }
}

/** Helper to map lineStyle to strokeDasharray */
function getDashArray(lineStyle?: EdgeLineStyle, isAsync?: boolean): string | undefined {
  if (lineStyle) {
    switch (lineStyle) {
      case 'solid': return undefined;
      case 'dashed': return '8,4';
      case 'dotted': return '3,4';
      case 'longDash': return '16,6';
      case 'dashDot': return '12,4,3,4';
    }
  }
  return isAsync ? '5,5' : undefined;
}

export const AnimatedEdge: React.FC<EdgeProps> = memo((props) => {
  const t = useTranslation();
  const {
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    selected: isCanvasSelected,
  } = props;

  const logicalData = useAppStore((s) => s.logicalData);
  const layoutEdges = useAppStore((s) => s.visualData.layoutEdges);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const isReadOnly = useAppStore((s) => s.isReadOnly);
  const canEdit = !isPlaying && !isReadOnly;
  const topology = getEdgeTopology(logicalData.edges, logicalData.sequences);
  const le = topology.edgesById.get(id);
  const ve = layoutEdges[id];
  const isReversed = le ? le.sourceId !== props.source : false;
  const isSelfLoop = le ? le.sourceId === le.targetId : false;
  const [isEditingInline, setIsEditingInline] = useState(false);

  const { index: siblingIndex, count: siblingCount } = topology.siblingsByEdge.get(id) ?? { index: -1, count: 0 };

  let offset = 0;
  if (siblingCount > 1 && siblingIndex >= 0) {
    const step = 30;
    const start = -((siblingCount - 1) * step) / 2;
    offset = start + siblingIndex * step;
  }

  if (le && le.sourceId > le.targetId) {
    offset = -offset;
  }

  const connectionType: EdgeConnectionType = ve?.connectionType ?? 'bezier';
  const sx = isReversed ? targetX : sourceX;
  const sy = isReversed ? targetY : sourceY;
  const sPos = (isReversed ? targetPosition : sourcePosition) as Position;
  const tx = isReversed ? sourceX : targetX;
  const ty = isReversed ? sourceY : targetY;
  const tPos = (isReversed ? sourcePosition : targetPosition) as Position;

  const { activeWaypoints, handlePointerDown, handleDoubleClick, handleSegmentPointerDown } = useWaypointInteraction(id, ve?.waypoints);

  // Compute path based on connectionType
  let [edgePath, defaultLabelX, defaultLabelY] = useMemo<[string, number, number]>(() => {
    if (activeWaypoints && activeWaypoints.length > 0) {
      if (connectionType === 'bezier') {
        return getSplineWaypointPath({ x: sx, y: sy }, { x: tx, y: ty }, activeWaypoints);
      }
      return getWaypointPath(
        { x: sx, y: sy },
        { x: tx, y: ty },
        activeWaypoints,
        connectionType === 'step' ? 0 : 12
      );
    }

    if (isSelfLoop) {
      return getSelfLoopPath(
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        siblingIndex >= 0 ? siblingIndex : 0,
        siblingCount,
      );
    }

    if (offset !== 0 && connectionType === 'bezier') {
      return getParallelBezierPath({
        sourceX: sx,
        sourceY: sy,
        sourcePosition: sPos,
        targetPosition: tPos,
        targetX: tx,
        targetY: ty,
        offset,
      });
    }

    switch (connectionType) {
      case 'smoothstep': {
        const [p, lx, ly] = getSmoothStepPath({
          sourceX: sx,
          sourceY: sy,
          sourcePosition: sPos,
          targetX: tx,
          targetY: ty,
          targetPosition: tPos,
          borderRadius: 12,
        });
        return [p, lx, ly];
      }
      case 'step': {
        const [p, lx, ly] = getSmoothStepPath({
          sourceX: sx,
          sourceY: sy,
          sourcePosition: sPos,
          targetX: tx,
          targetY: ty,
          targetPosition: tPos,
          borderRadius: 0,
        });
        return [p, lx, ly];
      }
      case 'straight': {
        const [p, lx, ly] = getStraightPath({
          sourceX: sx,
          sourceY: sy,
          targetX: tx,
          targetY: ty,
        });
        return [p, lx, ly];
      }
      case 'bezier':
      default: {
        const [p, lx, ly] = getBezierPath({
          sourceX: sx,
          sourceY: sy,
          sourcePosition: sPos,
          targetX: tx,
          targetY: ty,
          targetPosition: tPos,
        });
        return [p, lx, ly];
      }
    }
  }, [isSelfLoop, sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, siblingIndex, siblingCount, offset, connectionType, sx, sy, sPos, tx, ty, tPos, activeWaypoints]);

  const pathRef = useRef<SVGPathElement>(null);
  const [pathReady, setPathReady] = useState(false);

  useEffect(() => {
    if (pathRef.current && !pathReady) {
      setPathReady(true);
    }
  }); // Runs after every render to ensure pathRef triggers one update

  // Pre-allocate stable refs for particles (max 5 for repeat mode)
  const p0 = useRef<SVGGElement>(null);
  const p1 = useRef<SVGGElement>(null);
  const p2 = useRef<SVGGElement>(null);
  const p3 = useRef<SVGGElement>(null);
  const p4 = useRef<SVGGElement>(null);
  const particleRefs = useMemo(() => [p0, p1, p2, p3, p4], []);


  // Custom hook for animation calculation
  const { isAnimating, isSelected, isAsync, seqsForEdge, activeStepNumber } = useEdgeAnimation(id, pathRef, particleRefs);

  // Build step labels string
  const stepNums = seqsForEdge
    .map((s) => s.stepNumber)
    .sort((a, b) => a - b)
    .filter((value, index, self) => self.indexOf(value) === index);
  const caption = le?.properties?.topology ? le.description : le?.protocol;
  const protocolText = caption ? ` · ${caption}` : '';
  const stepLabel = stepNums.length > 0 ? `${stepNums.join(', ')}${protocolText}` : le?.properties?.topology ? le.description ?? '' : '';

  const { labelRef, labelX, labelY } = useEdgeLabelPlacement(pathRef, edgePath, { x: defaultLabelX, y: defaultLabelY }, ve?.labelPosition ?? 50, stepLabel, props.source, props.target);
  const reconnectSource = reconnectCenter({ x: sourceX, y: sourceY }, sourcePosition);
  const reconnectTarget = reconnectCenter({ x: targetX, y: targetY }, targetPosition);

  const appTheme = useAppStore((s) => s.theme);
  const themeColors = useMemo(() => getThemeEdgeColors(appTheme), [appTheme]);

  const hasCustomColor = !!(ve?.color);
  const customColor = ve?.color || themeColors.defaultColor;
  const activeColor = hasCustomColor ? ve!.color! : themeColors.activeColor;

  let isEdgeActive = false;
  if (isAnimating || isSelected || isCanvasSelected) isEdgeActive = true;

  const strokeColor = isEdgeActive ? activeColor : customColor;
  const particleType = resolveParticleType(ve?.particleType);

  // Arrowheads
  const showArrowLegacy = ve?.showArrow ?? false;
  const arrowEndType: EdgeArrowType = ve?.arrowEnd ?? (showArrowLegacy ? 'triangle' : 'none');
  const arrowStartType: EdgeArrowType = ve?.arrowStart ?? 'none';

  const markerEndId = arrowEndType !== 'none' ? `arrow-end-${id}-${isEdgeActive ? 'active' : 'idle'}` : undefined;
  const markerStartId = arrowStartType !== 'none' ? `arrow-start-${id}-${isEdgeActive ? 'active' : 'idle'}` : undefined;

  // Stroke width
  const baseStrokeWidth = ve?.strokeWidth ?? 2;
  const currentStrokeWidth = isEdgeActive ? baseStrokeWidth + 0.75 : baseStrokeWidth;

  const markerSize = Math.max(12.5, baseStrokeWidth * 2.5);
  const endMarkerRef = useRef<SVGMarkerElement>(null);
  const startMarkerRef = useRef<SVGMarkerElement>(null);
  useLayoutEffect(() => {
    const path = pathRef.current;
    if (!path || (arrowEndType === 'none' && arrowStartType === 'none')) return;
    const angles = endpointArrowAngles(path, markerSize * 0.8);
    endMarkerRef.current?.setAttribute('orient', String(angles.end));
    startMarkerRef.current?.setAttribute('orient', String(angles.start));
  }, [edgePath, markerSize, arrowEndType, arrowStartType, markerEndId, markerStartId]);

  // Dash pattern
  const strokeDasharray = getDashArray(ve?.lineStyle, isAsync);

  // Gradient
  const hasGradient = !!(ve?.gradientColor);
  const gradientId = hasGradient ? `grad-${id}-${isEdgeActive ? 'active' : 'idle'}` : undefined;
  const finalStroke = hasGradient ? `url(#${gradientId})` : strokeColor;

  // Glow intensity
  const glowIntensity: EdgeGlowIntensity = ve?.glowIntensity ?? 'none';
  let filterStyle: string | undefined = undefined;

  switch (glowIntensity) {
    case 'subtle':
      filterStyle = `drop-shadow(0 0 4px ${strokeColor}aa)`;
      break;
    case 'strong':
      filterStyle = `drop-shadow(0 0 8px ${strokeColor}dd)`;
      break;
    case 'neon':
      filterStyle = `drop-shadow(0 0 3px ${strokeColor}) drop-shadow(0 0 10px ${strokeColor})`;
      break;
    case 'none':
    default:
      filterStyle = undefined;
      break;
  }

  const canvasRenderStyle = useAppStore((s: any) => s.visualData?.canvas?.renderStyle || 'clean');
  const isSketchy = canvasRenderStyle === 'sketchy';

  const roughEdgePath = useMemo(() => {
    if (!isSketchy || !edgePath) return null;
    return getRoughCustomPath(edgePath, {
      roughness: 1.2,
      bowing: 1.2,
      strokeWidth: currentStrokeWidth,
    });
  }, [isSketchy, edgePath, currentStrokeWidth]);

  return (
    <g className="group" data-capture-state={`${isAnimating}:${activeStepNumber ?? ''}`}>
      {/* Dynamic defs for arrows & gradients */}
      <defs>
        {arrowEndType !== 'none' && (
          <marker
            ref={endMarkerRef}
            id={markerEndId}
            markerWidth={markerSize}
            markerHeight={markerSize * 0.8}
            viewBox="-1 -1 10 8"
            refX={arrowReference(arrowEndType)}
            refY="3"
            orient="auto"
            markerUnits="userSpaceOnUse"
          >
            {renderMarkerShape(arrowEndType, strokeColor, false)}
          </marker>
        )}
        {arrowStartType !== 'none' && (
          <marker
            ref={startMarkerRef}
            id={markerStartId}
            markerWidth={markerSize}
            markerHeight={markerSize * 0.8}
            viewBox="-1 -1 10 8"
            refX={arrowReference(arrowStartType, true)}
            refY="3"
            orient="auto"
            markerUnits="userSpaceOnUse"
          >
            {renderMarkerShape(arrowStartType, strokeColor, true)}
          </marker>
        )}
        {hasGradient && (
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={strokeColor} />
            <stop offset="100%" stopColor={ve!.gradientColor} />
          </linearGradient>
        )}
      </defs>

      {/* Invisible thicker path to make clicking the edge easier */}
      {canEdit && (
        <path
          d={edgePath}
          fill="none"
          stroke="transparent"
          strokeWidth={Math.max(16, currentStrokeWidth + 10)}
          className="react-flow__edge-interaction export-exclude"
          style={{ cursor: 'pointer' }}
        />
      )}

      {/* Underlying smooth path for particle trajectory measurement */}
      <path
        ref={pathRef}
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={0}
        style={{ pointerEvents: 'none' }}
      />

      {/* Visible edge line (Rough.js or smooth) */}
      <path
        d={isSketchy && roughEdgePath?.strokePath ? roughEdgePath.strokePath : edgePath}
        fill="none"
        strokeDasharray={strokeDasharray}
        className="react-flow__edge-path transition-all duration-150"
        style={{
          stroke: finalStroke,
          strokeWidth: currentStrokeWidth,
          filter: filterStyle,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }}
      />

      {/* Markers follow the exact smooth route, even when the visible line is sketchy. */}
      <path data-edge-arrow-layer d={edgePath} fill="none" stroke="none" pointerEvents="none"
        markerStart={markerStartId ? `url(#${markerStartId})` : undefined}
        markerEnd={markerEndId ? `url(#${markerEndId})` : undefined} />

      {/* Small visual affordances; React Flow retains separate 24px reconnect targets. */}
      {canEdit && isCanvasSelected && <g className="yada-edge-endpoints export-exclude" pointerEvents="none">
        <circle cx={reconnectSource.x} cy={reconnectSource.y} r={3.5} />
        <circle cx={reconnectTarget.x} cy={reconnectTarget.y} r={3.5} />
      </g>}

      {/* Playback particles using refs */}
      {isAnimating && particleRefs.map((ref, idx) => (
        <g
          key={`particle-${idx}`}
          ref={ref}
          data-capture-particle
          data-particle-id={`${id}:${idx}:${activeStepNumber}`}
          style={{ pointerEvents: 'none', display: 'none' }}
        >
          <AnimationParticle
            type={particleType}
            rotation={0}
            stepNumber={activeStepNumber}
            color={strokeColor}
          />
        </g>
      ))}

      {/* Orthogonal Segment Drag Handles */}
      {canEdit && (connectionType === 'step' || connectionType === 'smoothstep') && activeWaypoints.length >= 2 && (() => {
        const segments = [];
        for (let i = 0; i < activeWaypoints.length - 1; i++) {
          const p1 = activeWaypoints[i];
          const p2 = activeWaypoints[i + 1];
          const isVert = Math.abs(p1.x - p2.x) < 8 && Math.abs(p1.y - p2.y) > 16;
          const isHoriz = Math.abs(p1.y - p2.y) < 8 && Math.abs(p1.x - p2.x) > 16;
          if (isVert || isHoriz) {
            segments.push(
              <line
                key={`seg-${i}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="transparent"
                strokeWidth={14}
                style={{ cursor: isVert ? 'col-resize' : 'row-resize', pointerEvents: 'all' }}
                className="react-flow__edge-interaction export-exclude"
                onPointerDown={(e) => handleSegmentPointerDown(e, i, i + 1, isVert, { x: sx, y: sy }, { x: tx, y: ty })}
              />
            );
          }
        }
        return segments;
      })()}

      {/* Waypoint Handles */}
      {canEdit && activeWaypoints.map((wp, idx) => (
        <g key={`wp-${idx}`} className={`react-flow__edge-interaction export-exclude transition-opacity duration-200 ${isCanvasSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} style={{ pointerEvents: 'all' }}>
          <circle cx={wp.x} cy={wp.y} r={12} fill="transparent" onPointerDown={(e) => handlePointerDown(e, idx, false)} onDoubleClick={(e) => handleDoubleClick(e, idx)} className="cursor-grab active:cursor-grabbing" />
          <circle cx={wp.x} cy={wp.y} r={3.5} fill={activeColor} stroke="#fff" strokeWidth={1.5} style={{ pointerEvents: 'none' }} />
        </g>
      ))}

      {/* Ghost Handles for adding new waypoints */}
      {canEdit && isCanvasSelected && (() => {
        const ghosts = [];

        if (activeWaypoints.length === 0) {
          if (pathRef.current) {
            try {
              const totalLen = pathRef.current.getTotalLength();
              // The label is off the route. A short edge needs only one central handle,
              // clear of the endpoint reconnect targets; long edges retain two insertion sites.
              const fractions = totalLen < 96 ? [0.5] : [0.33, 0.67];
              fractions.forEach((fraction, index) => {
                const point = pathRef.current!.getPointAtLength(totalLen * fraction);
                ghosts.push(
                  <g key={`ghost-${index}`} className="react-flow__edge-interaction export-exclude" style={{ pointerEvents: 'all' }}>
                    <circle cx={point.x} cy={point.y} r={12} fill="transparent" onPointerDown={(e) => handlePointerDown(e, 0, true, { x: point.x, y: point.y })} className="cursor-grab hover:fill-slate-500/10" />
                    <circle cx={point.x} cy={point.y} r={2.5} fill="transparent" stroke="#64748b" strokeWidth={1} strokeDasharray="2 2" className="pointer-events-none" />
                  </g>
                );
              });
            } catch (e) {
              // Ignore if SVG is not fully ready
            }
          }
        } else {
          const points = [{x: sx, y: sy}, ...activeWaypoints, {x: tx, y: ty}];
          for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i+1];
            // Offset the ghost point slightly to 40% instead of 50% to prevent exact overlap with labels
            const mid = { x: p1.x + (p2.x - p1.x) * 0.4, y: p1.y + (p2.y - p1.y) * 0.4 };
            ghosts.push(
              <g key={`ghost-${i}`} className={`react-flow__edge-interaction export-exclude transition-opacity duration-200 ${isCanvasSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} style={{ pointerEvents: 'all' }}>
                <circle cx={mid.x} cy={mid.y} r={12} fill="transparent" onPointerDown={(e) => handlePointerDown(e, i, true, mid)} className="cursor-grab hover:fill-slate-500/10" />
                <circle cx={mid.x} cy={mid.y} r={2.5} fill="transparent" stroke="#64748b" strokeWidth={1} strokeDasharray="2 2" className="pointer-events-none" />
              </g>
            );
          }
        }
        return ghosts;
      })()}

      {/* Dynamic Step Order Labels overlay */}
      {stepLabel && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
              zIndex: isEditingInline ? 50 : 20,
            }}
            ref={labelRef}
            className="nodrag nopan yada-edge-label"
          >
            {isEditingInline ? (
              <InlineEdgeEditor
                edgeId={id}
                initialProtocol={le?.protocol || ''}
                initialDescription={le?.description || ''}
                initialStepNumber={seqsForEdge[0]?.stepNumber}
                sequenceId={seqsForEdge[0]?.id}
                onClose={() => setIsEditingInline(false)}
              />
            ) : (
              <div
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (canEdit) setIsEditingInline(true);
                }}
                className="yada-edge-label-chip"
                data-active={isEdgeActive}
                style={{ '--edge-accent': activeColor } as React.CSSProperties}
                title={`${stepLabel} · ${t.commonUi.quickEditConnection}`}
              >
                {isAnimating && activeStepNumber !== null ? `${activeStepNumber}${protocolText}` : stepLabel}
              </div>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
});


