import type { DocumentData } from './context';
import { getLayoutedElements } from '../../utils/layout';

export const fields = {
  add_node: 'ref name type parentId theme',
  update_node: 'id name type parentId theme',
  add_edge: 'ref sourceId targetId protocol description isAsync',
  update_edge: 'id sourceId targetId protocol description isAsync',
  add_step: 'ref edgeId stepNumber isAsync isRoundTrip duration delay process',
  update_step: 'id edgeId stepNumber isAsync isRoundTrip duration delay process',
  add_note: 'ref name description',
  update_note: 'id name description',
  remove: 'id',
  clear_flow: '',
  layout: 'direction',
};
type Op = Partial<
  Record<
    | 'ref'
    | 'name'
    | 'type'
    | 'parentId'
    | 'theme'
    | 'id'
    | 'sourceId'
    | 'targetId'
    | 'protocol'
    | 'description'
    | 'edgeId'
    | 'process'
    | 'direction',
    string
  >
> & {
  op: keyof typeof fields;
  duration?: number;
  delay?: number;
  stepNumber?: number;
  isAsync?: boolean;
  isRoundTrip?: boolean;
};
function check(condition: unknown): asserts condition {
  if (!condition) throw Error('Invalid operation or reference');
}
const numeric = ['duration', 'delay', 'stepNumber'],
  flags = ['isAsync', 'isRoundTrip'];
export const operationProperties = Object.fromEntries(
  ['op', ...new Set(Object.values(fields).join(' ').split(' ').filter(Boolean))].map((k) => [
    k,
    k === 'op'
      ? { type: 'string', enum: Object.keys(fields) }
      : { type: numeric.includes(k) ? 'integer' : flags.includes(k) ? 'boolean' : 'string' },
  ]),
);
export function prepare(data: DocumentData, raw: unknown, custom: string[] = [], tr = false) {
  check(Array.isArray(raw) && raw.length && raw.length <= 250);
  const { logical: l, visual: v } = structuredClone(data);
  // Bind approval to existing targets, including implicit removals. Unrelated
  // edits can be retained by preparing the same operations on the latest data.
  const targets = new Set<string>();
  const refs = new Map<string, string>(),
    effects: string[] = [];
  // Even a small request needs explicit approval if it rewires or removes existing content.
  let confirm = false,
    complex = raw.length > 2;
  const resolve = (key?: string) => refs.get(key ?? '') ?? key ?? '';
  function position(id: string, parentId?: string, section = false) {
    const siblingIds = l.nodes.filter((n) => n.parentId === parentId && n.id !== id).map((n) => n.id);
    if (!parentId) siblingIds.push(...Object.keys(v.annotations ?? {}).filter((key) => key !== id));
    const siblings = siblingIds.map((key) => v.layoutNodes[key]).filter(Boolean);
    const x = 20 + Math.max(parentId ? 0 : 30, ...siblings.map((n) => n.x + (n.width ?? 224) + 40));
    const y = 60,
      width = section ? 400 : 224,
      height = section ? 300 : 52;
    if (parentId) {
      const parent = v.layoutNodes[parentId];
      check(parent);
      parent.width = Math.max(parent.width ?? 400, x + width + 30);
      parent.height = Math.max(parent.height ?? 300, y + height + 30);
    }
    return { id, x, y, width, height, zIndex: section ? -1 : 0 };
  }
  function removeStep(id: string) {
    targets.add(id);
    l.sequences = l.sequences.filter((s) => s.id !== id);
    delete v.timelines[id];
  }
  function removeEdge(id: string) {
    targets.add(id);
    const steps = l.sequences.filter((s) => s.edgeId === id).map((s) => '#' + s.stepNumber);
    if (steps.length) effects.push((tr ? 'Silinecek adımlar' : 'Steps removed') + ' · ' + steps.join(', '));
    l.sequences.filter((s) => s.edgeId === id).forEach((s) => removeStep(s.id));
    l.edges = l.edges.filter((e) => e.id !== id);
    delete v.layoutEdges[id];
  }
  const node = (id: string) => l.nodes.find((n) => n.id === id);
  const label = (id: string) => node(id)?.name ?? v.annotations?.[id]?.header ?? id;
  const describe = (id: string) => {
    const edge = l.edges.find((e) => e.id === id);
    const step = l.sequences.find((s) => s.id === id);
    if (edge) return label(edge.sourceId) + ' → ' + label(edge.targetId) + ' (' + id + ')';
    return step ? '#' + step.stepNumber + ' (' + id + ')' : label(id);
  };
  for (const item of raw) {
    check(
      item &&
        typeof item === 'object' &&
        typeof item.op === 'string' &&
        Object.prototype.hasOwnProperty.call(fields, item.op),
    );
    const o: Op = item;
    const allowed = fields[o.op].split(' ');
    if (o.op === 'clear_flow') check(Object.keys(o).length === 1);
    if (o.op.startsWith('update_')) check(o.id && Object.keys(o).length > 2);
    for (const [key, value] of Object.entries(item)) {
      if (key === 'op') continue;
      check(allowed.includes(key));
      if (numeric.includes(key))
        check(
          typeof value === 'number' &&
            Number.isSafeInteger(value) &&
            value >= (key === 'delay' ? 0 : 1) &&
            value <= 86400000,
        );
      else if (flags.includes(key)) check(typeof value === 'boolean');
      else
        check(
          typeof value === 'string' &&
            (value.trim() || ['parentId', 'description', 'process', 'protocol'].includes(key)) &&
            !(
              value in Object.prototype &&
              ['id', 'ref', 'parentId', 'sourceId', 'targetId', 'edgeId'].includes(key)
            ),
        );
    }
    const add = o.op.startsWith('add_'),
      id = add ? 'ai-' + crypto.randomUUID() : resolve(o.id);
    for (const key of [o.id, o.edgeId, o.sourceId, o.targetId, o.parentId])
      if (key && !refs.has(key)) targets.add(key);
    if (add && o.ref) {
      check(o.ref.startsWith('$') && !refs.has(o.ref) && !node(o.ref));
      refs.set(o.ref, id);
    }
    const verb = add ? (tr ? 'Ekle' : 'Add') : tr ? 'Güncelle' : 'Update';
    if (o.op === 'add_node' || o.op === 'update_node') {
      const current = node(id);
      check(add ? o.name : current && v.layoutNodes[id]);
      const type = o.type ?? current?.type ?? 'server';
      check(
        [
          'client',
          'server',
          'database',
          'cache',
          'queue',
          'section',
          'gateway',
          'firewall',
          'load_balancer',
          ...custom,
        ].includes(type) || type === current?.type,
      );
      if (current && o.type && type !== current.type) {
        check(type !== 'section' && current.type !== 'section');
        complex = true;
      }
      const parentId = o.parentId === undefined ? current?.parentId : resolve(o.parentId) || undefined;
      check(!parentId || (type !== 'section' && node(parentId)?.type === 'section'));
      const name = o.name ?? current!.name;
      const previousName = current?.name;
      if (add) l.nodes.push({ id, name, type, ...(parentId ? { parentId } : {}) });
      else {
        Object.assign(current!, { name, type });
        if (parentId) current!.parentId = parentId;
        else delete current!.parentId;
      }
      if (add || o.parentId !== undefined)
        v.layoutNodes[id] = { ...v.layoutNodes[id], ...position(id, parentId, type === 'section') };
      if (o.theme) v.layoutNodes[id].theme = o.theme;
      if (o.parentId !== undefined && !add) complex = true;
      effects.push(
        verb +
          ' · ' +
          (previousName && name !== previousName ? previousName + ' → ' : '') +
          name +
          (o.theme ? ' · ' + o.theme : ''),
      );
    } else if (o.op === 'add_edge' || o.op === 'update_edge') {
      const old = l.edges.find((e) => e.id === id);
      check(add || old);
      const sourceId = resolve(o.sourceId ?? old?.sourceId),
        targetId = resolve(o.targetId ?? old?.targetId);
      check(
        node(sourceId) &&
          node(targetId) &&
          node(sourceId)?.type !== 'section' &&
          node(targetId)?.type !== 'section',
      );
      if (
        old &&
        (old.sourceId !== sourceId ||
          old.targetId !== targetId ||
          (o.isAsync !== undefined && old.isAsync !== o.isAsync))
      )
        complex = true;
      const edge = {
        ...old,
        id,
        sourceId,
        targetId,
        ...(o.protocol !== undefined ? { protocol: o.protocol } : {}),
        ...(o.description !== undefined ? { description: o.description } : {}),
        isAsync: o.isAsync ?? old?.isAsync ?? false,
      };
      if (add) {
        l.edges.push(edge);
        v.layoutEdges[id] = { id, sourceHandle: 'right:50', targetHandle: 'left:50', showArrow: true };
      } else Object.assign(old!, edge);
      effects.push(verb + ' · ' + label(sourceId) + ' → ' + label(targetId));
    } else if (o.op === 'add_step' || o.op === 'update_step') {
      const old = l.sequences.find((s) => s.id === id),
        edgeId = resolve(o.edgeId ?? old?.edgeId),
        edge = l.edges.find((e) => e.id === edgeId);
      check((add || old) && edge);
      if (old && edgeId !== old.edgeId) complex = true;
      const step = {
        ...old,
        id,
        edgeId,
        stepNumber:
          o.stepNumber ?? old?.stepNumber ?? Math.max(0, ...l.sequences.map((s) => s.stepNumber)) + 1,
        isAsync: o.isAsync ?? old?.isAsync ?? edge.isAsync,
        isRoundTrip: o.isRoundTrip ?? old?.isRoundTrip ?? false,
      };
      if (add) l.sequences.push(step);
      else Object.assign(old!, step);
      const timing = v.timelines[id];
      v.timelines[id] = {
        ...timing,
        sequenceId: id,
        delay: o.delay ?? timing?.delay ?? 0,
        duration: o.duration ?? timing?.duration ?? 1000,
      };
      if (o.process !== undefined)
        v.timelines[id].internalProcess = o.process ? { text: o.process, duration: 2000 } : undefined;
      if (o.isRoundTrip !== undefined) v.timelines[id].animationMode = o.isRoundTrip ? 'roundTrip' : 'normal';
      complex = true;
      effects.push(
        verb + ' · #' + step.stepNumber + ' ' + label(edge.sourceId) + ' → ' + label(edge.targetId),
      );
    } else if (o.op === 'clear_flow') {
      confirm = true;
      effects.push((tr ? 'Akışı temizle' : 'Clear flow') + ' (' + l.sequences.length + ')');
      data.logical.sequences.forEach((step) => targets.add(step.id));
      l.sequences = [];
      v.timelines = {};
    } else if (o.op === 'remove') {
      check(id);
      confirm = true;
      effects.push((tr ? 'Sil' : 'Remove') + ' · ' + describe(id));
      if (node(id) || v.annotations?.[id]) {
        check(!l.nodes.some((n) => n.parentId === id));
        for (const e of l.edges.filter((e) => e.sourceId === id || e.targetId === id)) {
          effects.push(describe(e.id));
          removeEdge(e.id);
        }
        l.nodes = l.nodes.filter((n) => n.id !== id);
        delete v.layoutNodes[id];
        delete v.annotations?.[id];
      } else if (l.edges.some((e) => e.id === id)) removeEdge(id);
      else {
        check(l.sequences.some((s) => s.id === id));
        removeStep(id);
      }
    } else if (o.op === 'layout') {
      data.logical.nodes.forEach((node) => targets.add(node.id));
      data.logical.edges.forEach((edge) => targets.add(edge.id));
      check(!o.direction || o.direction === 'LR' || o.direction === 'TB');
      const nodes = l.nodes
        .filter((n) => !n.parentId)
        .map(({ id }) => ({
          id,
          data: {},
          position: { x: 0, y: 0 },
          width: v.layoutNodes[id].width,
          height: v.layoutNodes[id].height,
        }));
      const edges = l.edges
        .map((e) => ({
          id: e.id,
          source: node(e.sourceId)?.parentId ?? e.sourceId,
          target: node(e.targetId)?.parentId ?? e.targetId,
        }))
        .filter((e) => e.source !== e.target);
      for (const n of getLayoutedElements(nodes, edges, o.direction === 'TB' ? 'TB' : 'LR'))
        Object.assign(v.layoutNodes[n.id], n.position);
      effects.push(tr ? 'Tüm diyagramı düzenle' : 'Arrange entire diagram');
      confirm = true;
    } else {
      v.annotations ??= {};
      if (add) {
        check(o.name);
        v.layoutNodes[id] = { ...position(id), height: 160 };
        v.annotations[id] = {
          id,
          header: o.name,
          body: o.description ?? '',
          alwaysVisible: true,
          startTime: 0,
          endTime: 0,
          style: {
            borderColor: '#fde047',
            backgroundColor: '#fef08a',
            textColor: '#111827',
            fontFamily: 'sans-serif',
            fontSize: 14,
            borderRadius: 6,
            opacity: 1,
          },
        };
      } else {
        const note = v.annotations[id];
        check(note);
        note.header = o.name ?? note.header;
        note.body = o.description ?? note.body;
      }
      effects.push(verb + ' · ' + v.annotations[id].header);
    }
  }
  check(
    l.edges.every((e) => node(e.sourceId) && node(e.targetId)) &&
      l.sequences.every((s) => l.edges.some((e) => e.id === s.edgeId)),
  );
  const before = data.visual;
  const scope = JSON.stringify([
    effects,
    ...[data.logical.nodes, data.logical.edges, data.logical.sequences].map((items) =>
      items.filter((item) => targets.has(item.id)),
    ),
    ...[before.layoutNodes, before.layoutEdges, before.annotations, before.timelines].map((map) =>
      Object.entries(map ?? {}).filter(([key]) => targets.has(key)),
    ),
  ]);
  return { logical: l, visual: v, scope, effects, confirm: confirm || complex, complex };
}
