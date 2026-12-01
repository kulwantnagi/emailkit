import { describe, it, expect } from 'vitest';
import { compileGraph, createNode, graphFromSteps, nextStepNumber, type CanvasEdgeData } from './graph';

const edge = (from: string, port: string, to: string): CanvasEdgeData => ({
  id: `${from}-${port}-${to}`,
  fromNodeId: from,
  fromPortId: port,
  toNodeId: to,
});

describe('compileGraph', () => {
  it('keeps filter branches as separate paths instead of flattening them', () => {
    const nodes = [
      createNode('TRIGGER', { x: 0, y: 0 }, 't'),
      createNode('FILTER', { x: 0, y: 0 }, 'f'),
      createNode('EMAIL', { x: 0, y: 0 }, 'yesMail'),
      createNode('ADD_TO_LIST', { x: 0, y: 0 }, 'noTag'),
    ];
    const { steps, warnings } = compileGraph(nodes, [
      edge('t', 'bottom', 'f'),
      edge('f', 'yes', 'yesMail'),
      edge('f', 'no', 'noTag'),
    ]);

    expect(warnings).toEqual([]);
    const filter = steps.find((s) => s.config.nodeId === 'f')!;
    expect(filter.stepNumber).toBe(1);
    expect(filter.actionType).toBe('CONDITIONAL_FILTER');
    const yes = steps.find((s) => s.config.nodeId === 'yesMail')!;
    const no = steps.find((s) => s.config.nodeId === 'noTag')!;
    expect(filter.config.next).toEqual({ yes: yes.stepNumber, no: no.stepNumber });
    // The yes path must not fall through into the no path.
    expect(yes.config.next).toEqual({});
  });

  it('maps side handles onto branches: left = first label, right = last', () => {
    const nodes = [
      createNode('TRIGGER', { x: 0, y: 0 }, 't'),
      createNode('LIST_STATUS', { x: 0, y: 0 }, 'ls'),
      createNode('EMAIL', { x: 0, y: 0 }, 'a'),
      createNode('EMAIL', { x: 0, y: 0 }, 'b'),
      createNode('EMAIL', { x: 0, y: 0 }, 'c'),
    ];
    const { steps } = compileGraph(nodes, [
      edge('t', 'bottom', 'ls'),
      edge('ls', 'left', 'a'),
      edge('ls', 'bottom', 'b'),
      edge('ls', 'right', 'c'),
    ]);
    const n = (id: string) => steps.find((s) => s.config.nodeId === id)!.stepNumber;
    expect(steps[0].config.next).toEqual({ not_in_list: n('a'), active: n('b'), non_active: n('c') });
  });

  it('compiles every node type to an action the executor knows', () => {
    const types = ['DELAY', 'EMAIL', 'FILTER', 'AB_TEST', 'LIST_STATUS', 'ADD_TO_LIST', 'REMOVE_FROM_LIST', 'WEBHOOK'] as const;
    const nodes = [createNode('TRIGGER', { x: 0, y: 0 }, 't'), ...types.map((t) => createNode(t, { x: 0, y: 0 }, t))];
    const edges = [edge('t', 'bottom', types[0]), ...types.slice(1).map((t, i) => edge(types[i], 'bottom', t))];
    const { steps } = compileGraph(nodes, edges);
    expect(steps.map((s) => s.actionType)).toEqual([
      'DELAY_DURATION', 'SEND_EMAIL', 'CONDITIONAL_FILTER', 'AB_SPLIT', 'LIST_STATUS', 'ADD_TAG', 'REMOVE_TAG', 'TRIGGER_WEBHOOK',
    ]);
  });

  it('warns about fan-out and disconnected nodes', () => {
    const nodes = [
      createNode('TRIGGER', { x: 0, y: 0 }, 't'),
      { ...createNode('EMAIL', { x: 0, y: 0 }, 'e'), title: 'Welcome' },
      createNode('EMAIL', { x: 0, y: 0 }, 'x'),
      createNode('EMAIL', { x: 0, y: 0 }, 'y'),
      createNode('WEBHOOK', { x: 0, y: 0 }, 'orphan'),
    ];
    const { warnings } = compileGraph(nodes, [edge('t', 'bottom', 'e'), edge('e', 'bottom', 'x'), edge('e', 'right', 'y')]);
    expect(warnings.some((w) => w.includes('"Welcome" has more than one connection'))).toBe(true);
    expect(warnings.some((w) => w.includes('not connected to the trigger'))).toBe(true);
  });
});

describe('nextStepNumber', () => {
  it('follows compiled links and ends on a missing branch', () => {
    const step = { stepNumber: 1, config: { next: { yes: 2 } } };
    expect(nextStepNumber(step, 'yes', 5)).toBe(2);
    expect(nextStepNumber(step, 'no', 5)).toBeNull();
  });

  it('falls through linearly for legacy steps, stopping on a failed filter', () => {
    expect(nextStepNumber({ stepNumber: 1, config: {} }, undefined, 3)).toBe(2);
    expect(nextStepNumber({ stepNumber: 3, config: {} }, undefined, 3)).toBeNull();
    expect(nextStepNumber({ stepNumber: 1, config: {} }, 'no', 3)).toBeNull();
  });
});

describe('graphFromSteps', () => {
  it('round-trips legacy linear steps through the compiler', () => {
    const { nodes, edges } = graphFromSteps(
      [
        { stepType: 'ACTION', actionType: 'SEND_EMAIL', config: { emailSubject: 'Hi' } },
        { stepType: 'DELAY', actionType: 'DELAY_DURATION', config: { delayAmount: 2, delayUnit: 'days' } },
        { stepType: 'ACTION', actionType: 'ADD_TAG', config: { listId: 'tag1' } },
      ],
      'WEBHOOK'
    );
    const { steps, triggerType } = compileGraph(nodes, edges);
    expect(triggerType).toBe('WEBHOOK');
    expect(steps.map((s) => s.actionType)).toEqual(['SEND_EMAIL', 'DELAY_DURATION', 'ADD_TAG']);
    expect(steps[1].config).toMatchObject({ amount: 2, unit: 'days', next: { next: 3 } });
  });
});
