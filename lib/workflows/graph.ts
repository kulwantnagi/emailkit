/**
 * Workflow Graph module: the single owner of the automation node vocabulary.
 * The canvas UI builds graphs from these definitions, the save route compiles
 * them into WorkflowSteps, and the executor follows the branch links they carry.
 */

export type CanvasNodeType =
  | 'TRIGGER'
  | 'DELAY'
  | 'EMAIL'
  | 'FILTER'
  | 'AB_TEST'
  | 'LIST_STATUS'
  | 'ADD_TO_LIST'
  | 'REMOVE_FROM_LIST'
  | 'WEBHOOK';

export interface CanvasPort {
  id: string;
  label?: string;
  color?: string; // hex or tailwind class
  type: 'output' | 'input';
}

export interface CanvasNodeData {
  id: string;
  type: CanvasNodeType;
  title: string;
  subtitle?: string;
  x: number;
  y: number;
  config: {
    description?: string;
    listId?: string;
    listName?: string;
    subscriptionStatus?: 'Subscribed' | 'Unsubscribed' | 'Cleaned';
    delayAmount?: number;
    delayUnit?: 'minutes' | 'hours' | 'days' | 'weeks';
    emailSubject?: string;
    emailBody?: string;
    fromName?: string;
    filterField?: string;
    filterOperator?: string;
    filterValue?: string;
    splitPercent?: number;
    webhookUrl?: string;
    webhookMethod?: 'POST' | 'GET';
    triggerType?: string;
    [key: string]: any;
  };
  outputPorts: CanvasPort[];
}

export interface CanvasEdgeData {
  id: string;
  fromNodeId: string;
  fromPortId: string;
  toNodeId: string;
  toPortId?: string;
}

export interface AutomationGraph {
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  name: string;
  listId?: string;
  exitOnReply: boolean;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED';
}

/** Step actions the executor understands. */
export type StepActionType =
  | 'DELAY_DURATION'
  | 'SEND_EMAIL'
  | 'ADD_TAG'
  | 'REMOVE_TAG'
  | 'TRIGGER_WEBHOOK'
  | 'CONDITIONAL_FILTER'
  | 'AB_SPLIT'
  | 'LIST_STATUS';

export const DEFAULT_BRANCH = 'next';

export interface CompiledStep {
  stepNumber: number;
  stepType: 'ACTION' | 'DELAY';
  actionType: StepActionType;
  /** Node config plus `next`: branch name → stepNumber (absent branch = run ends). */
  config: Record<string, any> & { nodeId: string; next: Record<string, number> };
}

interface NodeDefinition {
  defaultTitle: string;
  outputPorts: CanvasPort[];
  defaultConfig?: CanvasNodeData['config'];
  /**
   * Which branch an edge leaving this node takes. Side handles map onto the labelled
   * branches in the order they're drawn on the card (left → first, right → last).
   */
  branchForPort(portId: string | undefined): string;
  compile?(config: CanvasNodeData['config']): { stepType: CompiledStep['stepType']; actionType: StepActionType; config: Record<string, any> };
}

const linear = () => DEFAULT_BRANCH;

const sideBranches =
  (left: string, middle: string, right: string) =>
  (port: string | undefined): string => {
    if (!port || port === 'bottom') return middle;
    if (port === 'left' || port === left) return left;
    if (port === 'right' || port === right) return right;
    if (port === middle) return middle;
    return port;
  };

export const NODE_DEFINITIONS: Record<CanvasNodeType, NodeDefinition> = {
  TRIGGER: {
    defaultTitle: 'Trigger',
    outputPorts: [{ id: 'out-1', type: 'output' }],
    defaultConfig: { triggerType: 'SUBSCRIBER_CREATED' },
    branchForPort: linear,
  },
  DELAY: {
    defaultTitle: 'Delay',
    outputPorts: [{ id: 'out-1', type: 'output' }],
    branchForPort: linear,
    compile: (cfg) => ({
      stepType: 'DELAY',
      actionType: 'DELAY_DURATION',
      config: { ...cfg, amount: cfg.delayAmount || cfg.amount || 1, unit: cfg.delayUnit || cfg.unit || 'days' },
    }),
  },
  EMAIL: {
    defaultTitle: 'Email',
    outputPorts: [{ id: 'out-1', type: 'output' }],
    branchForPort: linear,
    compile: (cfg) => ({ stepType: 'ACTION', actionType: 'SEND_EMAIL', config: { ...cfg } }),
  },
  FILTER: {
    defaultTitle: 'Filter',
    outputPorts: [
      { id: 'yes', label: 'Yes', color: 'bg-emerald-500', type: 'output' },
      { id: 'no', label: 'No', color: 'bg-rose-500', type: 'output' },
    ],
    branchForPort: sideBranches('yes', 'yes', 'no'),
    compile: (cfg) => ({ stepType: 'ACTION', actionType: 'CONDITIONAL_FILTER', config: { ...cfg } }),
  },
  AB_TEST: {
    defaultTitle: 'A/B Test',
    outputPorts: [
      { id: 'a', label: 'A', color: 'bg-indigo-500', type: 'output' },
      { id: 'b', label: 'B', color: 'bg-purple-500', type: 'output' },
    ],
    defaultConfig: { splitPercent: 50 },
    branchForPort: sideBranches('a', 'a', 'b'),
    compile: (cfg) => ({
      stepType: 'ACTION',
      actionType: 'AB_SPLIT',
      config: { ...cfg, splitPercent: cfg.splitPercent ?? 50 },
    }),
  },
  LIST_STATUS: {
    defaultTitle: 'List Status',
    outputPorts: [
      { id: 'not_in_list', label: 'Not in List', color: 'bg-slate-400', type: 'output' },
      { id: 'active', label: 'Active', color: 'bg-emerald-500', type: 'output' },
      { id: 'non_active', label: 'Non-Active', color: 'bg-amber-500', type: 'output' },
    ],
    branchForPort: sideBranches('not_in_list', 'active', 'non_active'),
    compile: (cfg) => ({ stepType: 'ACTION', actionType: 'LIST_STATUS', config: { ...cfg } }),
  },
  ADD_TO_LIST: {
    defaultTitle: 'Add to List',
    outputPorts: [{ id: 'out-1', type: 'output' }],
    defaultConfig: { subscriptionStatus: 'Subscribed' },
    branchForPort: linear,
    compile: (cfg) => ({ stepType: 'ACTION', actionType: 'ADD_TAG', config: { ...cfg, tagId: cfg.listId || cfg.tagId } }),
  },
  REMOVE_FROM_LIST: {
    defaultTitle: 'Remove from List',
    outputPorts: [{ id: 'out-1', type: 'output' }],
    branchForPort: linear,
    compile: (cfg) => ({ stepType: 'ACTION', actionType: 'REMOVE_TAG', config: { ...cfg, tagId: cfg.listId || cfg.tagId } }),
  },
  WEBHOOK: {
    defaultTitle: 'Webhook',
    outputPorts: [{ id: 'out-1', type: 'output' }],
    defaultConfig: { webhookMethod: 'POST' },
    branchForPort: linear,
    compile: (cfg) => ({
      stepType: 'ACTION',
      actionType: 'TRIGGER_WEBHOOK',
      config: { ...cfg, url: cfg.webhookUrl || cfg.url, method: cfg.webhookMethod || cfg.method || 'POST' },
    }),
  },
};

export function isBranchNode(type: CanvasNodeType): boolean {
  return NODE_DEFINITIONS[type].outputPorts.length > 1;
}

export function createNode(type: CanvasNodeType, position: { x: number; y: number }, id = `node-${Date.now()}`): CanvasNodeData {
  const def = NODE_DEFINITIONS[type];
  return {
    id,
    type,
    title: def.defaultTitle,
    x: position.x,
    y: position.y,
    config: { ...(def.defaultConfig || {}) },
    outputPorts: def.outputPorts.map((p) => ({ ...p })),
  };
}

export interface CompileResult {
  triggerType: string;
  steps: CompiledStep[];
  warnings: string[];
}

/**
 * Compiles the canvas into executor steps. Every reachable node becomes one step;
 * branches are kept as `config.next` links instead of being flattened into one line.
 */
export function compileGraph(nodes: CanvasNodeData[], edges: CanvasEdgeData[]): CompileResult {
  const warnings: string[] = [];
  const trigger = nodes.find((n) => n.type === 'TRIGGER');
  const triggerType = trigger?.config.triggerType || 'SUBSCRIBER_CREATED';
  if (!trigger) return { triggerType, steps: [], warnings: ['The automation has no trigger.'] };

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const outgoing = (nodeId: string) =>
    edges.filter((e) => e.fromNodeId === nodeId && e.toNodeId !== nodeId && byId.has(e.toNodeId));

  // Runs start at step 1, so only the trigger's first connection is an entry point.
  const triggerTargets = outgoing(trigger.id);
  if (triggerTargets.length > 1) {
    warnings.push('The trigger connects to more than one step; only the first connection runs.');
  }

  // Number reachable nodes breadth-first so step order stays readable in run logs.
  const order: string[] = [];
  const seen = new Set<string>([trigger.id]);
  const queue = triggerTargets.slice(0, 1).map((e) => e.toNodeId);
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    if (byId.get(id)!.type === 'TRIGGER') continue;
    order.push(id);
    outgoing(id).forEach((e) => queue.push(e.toNodeId));
  }
  const stepNumberOf = new Map(order.map((id, i) => [id, i + 1]));

  const steps: CompiledStep[] = order.map((id) => {
    const node = byId.get(id)!;
    const def = NODE_DEFINITIONS[node.type];
    const compiled = def.compile!(node.config || {});

    const next: Record<string, number> = {};
    for (const edge of outgoing(id)) {
      const branch = def.branchForPort(edge.fromPortId);
      const target = stepNumberOf.get(edge.toNodeId);
      if (target === undefined) continue;
      if (branch in next) {
        warnings.push(`"${node.title}" has more than one connection on its ${branch === DEFAULT_BRANCH ? 'output' : `"${branch}" branch`}; only the first runs.`);
        continue;
      }
      next[branch] = target;
    }

    return {
      stepNumber: stepNumberOf.get(id)!,
      stepType: compiled.stepType,
      actionType: compiled.actionType,
      config: { ...compiled.config, nodeId: id, next },
    };
  });

  const unreachable = nodes.filter((n) => n.type !== 'TRIGGER' && !seen.has(n.id));
  if (unreachable.length) {
    warnings.push(`${unreachable.length} step(s) are not connected to the trigger and will never run.`);
  }

  return { triggerType, steps, warnings };
}

const ACTION_TO_NODE: Partial<Record<string, CanvasNodeType>> = {
  DELAY_DURATION: 'DELAY',
  SEND_EMAIL: 'EMAIL',
  ADD_TAG: 'ADD_TO_LIST',
  ASSIGN_TAG: 'ADD_TO_LIST',
  REMOVE_TAG: 'REMOVE_FROM_LIST',
  TRIGGER_WEBHOOK: 'WEBHOOK',
  HTTP_REQUEST: 'WEBHOOK',
  CONDITIONAL_FILTER: 'FILTER',
  AB_SPLIT: 'AB_TEST',
  LIST_STATUS: 'LIST_STATUS',
};

/** Rebuilds a simple vertical canvas for workflows saved before the canvas existed. */
export function graphFromSteps(
  steps: { stepType: string; actionType: string; config: any }[],
  triggerType: string
): { nodes: CanvasNodeData[]; edges: CanvasEdgeData[] } {
  const trigger = createNode('TRIGGER', { x: 420, y: 60 }, 'node-trigger-1');
  trigger.config.triggerType = triggerType || 'SUBSCRIBER_CREATED';
  const nodes: CanvasNodeData[] = [trigger];
  const edges: CanvasEdgeData[] = [];

  steps
    .filter((s) => s.stepType !== 'TRIGGER')
    .forEach((s, idx) => {
      const type = s.stepType === 'DELAY' ? 'DELAY' : ACTION_TO_NODE[s.actionType] || 'EMAIL';
      const node = createNode(type, { x: 420, y: 60 + (idx + 1) * 140 }, `node-step-${idx + 1}`);
      node.config = { ...node.config, ...(s.config || {}) };
      edges.push({
        id: `edge-${idx + 1}`,
        fromNodeId: nodes[nodes.length - 1].id,
        fromPortId: 'bottom',
        toNodeId: node.id,
      });
      nodes.push(node);
    });

  return { nodes, edges };
}

/**
 * Where a run goes after a step. Steps compiled from the canvas carry `next` links;
 * older linear workflows fall through to the following step number.
 * Returns null when the run should end.
 */
export function nextStepNumber(
  step: { stepNumber: number; config: unknown },
  branch: string | undefined,
  lastStepNumber: number
): number | null {
  const next = (step.config as { next?: Record<string, number> } | null)?.next;
  if (next && typeof next === 'object') {
    return next[branch ?? DEFAULT_BRANCH] ?? null;
  }
  if (branch === 'no') return null;
  return step.stepNumber < lastStepNumber ? step.stepNumber + 1 : null;
}
