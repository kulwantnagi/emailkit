'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { toast } from '@/lib/ui/feedback';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  RotateCcw,
  RotateCw,
  Info,
  Loader2,
  Trash2,
  Plus,
  Play,
  Check,
  ChevronDown,
} from 'lucide-react';
import { Modal, ModalBody } from '@/components/ui/Modal';
import {
  CanvasNodeData,
  CanvasEdgeData,
  CanvasNodeType,
} from '@/components/automations/types';
import { createNode, graphFromSteps, isBranchNode } from '@/lib/workflows/graph';
import { NodePalette, PALETTE_ITEMS } from '@/components/automations/NodePalette';
import { CanvasNode, getNodeVisuals } from '@/components/automations/CanvasNode';
import { NodeConfigDrawer } from '@/components/automations/NodeConfigDrawer';
import { CanvasToolbar } from '@/components/automations/CanvasToolbar';
import { Minimap } from '@/components/automations/Minimap';

// Initial default node tree matching the user's screenshot
const DEFAULT_NODES: CanvasNodeData[] = [
  createNode('TRIGGER', { x: 420, y: 60 }, 'node-trigger-1'),
  { ...createNode('FILTER', { x: 420, y: 200 }, 'node-filter-1'), subtitle: '0 conditions' },
  { ...createNode('LIST_STATUS', { x: 270, y: 380 }, 'node-list-status-1'), subtitle: 'Select a list' },
  {
    ...createNode('ADD_TO_LIST', { x: 570, y: 380 }, 'node-add-to-list-1'),
    subtitle: 'Configure',
    config: { description: '', listId: '', subscriptionStatus: 'Subscribed' },
  },
];

const DEFAULT_EDGES: CanvasEdgeData[] = [
  {
    id: 'edge-1',
    fromNodeId: 'node-trigger-1',
    fromPortId: 'out-1',
    toNodeId: 'node-filter-1',
  },
  {
    id: 'edge-2',
    fromNodeId: 'node-filter-1',
    fromPortId: 'yes',
    toNodeId: 'node-list-status-1',
  },
  {
    id: 'edge-3',
    fromNodeId: 'node-filter-1',
    fromPortId: 'no',
    toNodeId: 'node-add-to-list-1',
  },
];

export default function AutomationCanvasBuilderPage() {
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();

  // Automation meta state
  const [automationName, setAutomationName] = useState('Create Automation');
  const [selectedListId, setSelectedListId] = useState('');
  const [exitOnReply, setExitOnReply] = useState(false);
  const [status, setStatus] = useState<'DRAFT' | 'ACTIVE' | 'PAUSED'>('DRAFT');

  // Canvas graph state
  const [nodes, setNodes] = useState<CanvasNodeData[]>(DEFAULT_NODES);
  const [edges, setEdges] = useState<CanvasEdgeData[]>(DEFAULT_EDGES);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('node-add-to-list-1');
  const [isDirty, setIsDirty] = useState(false);

  // Available lists / tags
  const [lists, setLists] = useState<Array<{ id: string; name: string }>>([]);

  // Viewport & Pan/Zoom
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const canvasRef = useRef<HTMLDivElement>(null);

  // Dragging state
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; nodeX: number; nodeY: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ mouseX: number; mouseY: number; panX: number; panY: number } | null>(null);

  // Quick Add popup state
  const [quickAddPort, setQuickAddPort] = useState<{ nodeId: string; portId: string } | null>(null);

  // History for Undo / Redo
  const [history, setHistory] = useState<Array<{ nodes: CanvasNodeData[]; edges: CanvasEdgeData[] }>>([]);
  const [redoStack, setRedoStack] = useState<Array<{ nodes: CanvasNodeData[]; edges: CanvasEdgeData[] }>>([]);

  // Saving & Loading
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Test execution state
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [lastWebhookData, setLastWebhookData] = useState<any>(null);
  const [templates, setTemplates] = useState<any[]>([]);

  // Arrow connection drawing state
  const [connectingFrom, setConnectingFrom] = useState<{
    nodeId: string;
    side: string;
  } | null>(null);
  const [mouseCanvasPos, setMouseCanvasPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Cancel connection on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConnectingFrom(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Fetch initial workflow & list options
  useEffect(() => {
    fetchWorkflowAndLists();
  }, [id]);

  const fetchWorkflowAndLists = async () => {
    try {
      setLoading(true);
      // Fetch workflow
      const wfRes = await fetch(`/api/automations/${id}`);
      const wfData = await wfRes.json();

      // Fetch tags/lists
      const tagRes = await fetch('/api/tags');
      const tagData = await tagRes.json();
      const tagsList = tagData.success && Array.isArray(tagData.data)
        ? tagData.data.map((t: any) => ({ id: t.id, name: t.name }))
        : [];

      // Fetch segments
      const segRes = await fetch('/api/segments');
      const segData = await segRes.json();
      const segsList = segData.success && Array.isArray(segData.data)
        ? segData.data.map((s: any) => ({ id: s.id, name: `[Segment] ${s.name}` }))
        : [];

      // Fetch pre-saved email templates
      const tplRes = await fetch('/api/templates');
      const tplData = await tplRes.json();
      if (tplData.success && Array.isArray(tplData.data)) {
        setTemplates(tplData.data);
      }

      setLists([...tagsList, ...segsList]);

      if (wfData.success && wfData.data) {
        const wf = wfData.data;
        setAutomationName(wf.name || 'Create Automation');
        setStatus(wf.status || 'DRAFT');

        const cfg = wf.triggerConfig || {};
        if (cfg.listId) setSelectedListId(cfg.listId);
        if (cfg.exitOnReply !== undefined) setExitOnReply(cfg.exitOnReply);
        if (cfg.zoom) setZoom(cfg.zoom);
        if (cfg.pan) setPan(cfg.pan);
        if (cfg.lastWebhookPayload) setLastWebhookData(cfg.lastWebhookPayload);

        if (Array.isArray(cfg.canvasNodes) && cfg.canvasNodes.length > 0) {
          setNodes(cfg.canvasNodes);
          setEdges(Array.isArray(cfg.canvasEdges) ? cfg.canvasEdges : []);
        } else if (Array.isArray(wf.steps) && wf.steps.length > 0) {
          // Construct visual nodes from existing linear steps if any
          const legacy = graphFromSteps(wf.steps, wf.triggerType);
          setNodes(legacy.nodes);
          setEdges(legacy.edges);
        }
      }
    } catch (err) {
      console.error('Failed to load automation:', err);
    } finally {
      setLoading(false);
    }
  };

  // Record history snapshot before mutating graph
  const pushHistory = useCallback(() => {
    setHistory((prev) => [...prev.slice(-20), { nodes, edges }]);
    setRedoStack([]);
    setIsDirty(true);
  }, [nodes, edges]);

  // Undo
  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setRedoStack((r) => [...r, { nodes, edges }]);
    setNodes(prev.nodes);
    setEdges(prev.edges);
    setHistory((h) => h.slice(0, -1));
    setIsDirty(true);
  };

  // Redo
  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistory((h) => [...h, { nodes, edges }]);
    setNodes(next.nodes);
    setEdges(next.edges);
    setRedoStack((r) => r.slice(0, -1));
    setIsDirty(true);
  };

  // Add node from Palette
  const handleAddNode = (type: CanvasNodeType) => {
    pushHistory();
    const visuals = getNodeVisuals(type);
    const newId = `node-${Date.now()}`;

    // Place node near center of canvas viewport
    const newX = Math.round((-pan.x + 380) / zoom);
    const newY = Math.round((-pan.y + 240) / zoom);

    const newNode = { ...createNode(type, { x: newX, y: newY }, newId), title: visuals.defaultTitle };

    setNodes((prev) => [...prev, newNode]);
    setSelectedNodeId(newId);
  };

  // Quick Add from "+" button under an output port
  const handleQuickAdd = (fromNodeId: string, fromPortId: string) => {
    setQuickAddPort({ nodeId: fromNodeId, portId: fromPortId });
  };

  const handleSelectQuickAddType = (type: CanvasNodeType) => {
    if (!quickAddPort) return;
    pushHistory();

    const fromNode = nodes.find((n) => n.id === quickAddPort.nodeId);
    const visuals = getNodeVisuals(type);
    const newId = `node-${Date.now()}`;

    // Position newly created node: offset horizontally if originating from a branch
    let fromX = fromNode ? fromNode.x : 400;
    let fromY = fromNode ? fromNode.y + 160 : 300;

    if (fromNode && isBranchNode(fromNode.type)) {
      if (quickAddPort.portId === 'yes' || quickAddPort.portId === 'a' || quickAddPort.portId === 'not_in_list') {
        fromX = fromNode.x - 140;
        fromY = fromNode.y + 200;
      } else if (quickAddPort.portId === 'no' || quickAddPort.portId === 'b' || quickAddPort.portId === 'non_active') {
        fromX = fromNode.x + 140;
        fromY = fromNode.y + 200;
      } else if (quickAddPort.portId === 'active') {
        fromX = fromNode.x;
        fromY = fromNode.y + 200;
      }
    }

    const newNode = { ...createNode(type, { x: fromX, y: fromY }, newId), title: visuals.defaultTitle };

    const newEdge: CanvasEdgeData = {
      id: `edge-${Date.now()}`,
      fromNodeId: quickAddPort.nodeId,
      fromPortId: quickAddPort.portId,
      toNodeId: newId,
      toPortId: 'top',
    };

    setNodes((prev) => [...prev, newNode]);
    setEdges((prev) => [...prev.filter((e) => !(e.fromNodeId === quickAddPort.nodeId && e.fromPortId === quickAddPort.portId)), newEdge]);
    setSelectedNodeId(newId);
    setQuickAddPort(null);
  };

  // Delete node
  const handleDeleteNode = (nodeId: string) => {
    pushHistory();
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId));
    if (selectedNodeId === nodeId) {
      setSelectedNodeId(null);
    }
  };

  // Update node config from drawer
  const handleUpdateNode = (updatedNode: CanvasNodeData) => {
    setIsDirty(true);
    setNodes((prev) => prev.map((n) => (n.id === updatedNode.id ? updatedNode : n)));
  };

  // Auto Layout
  const handleAutoLayout = () => {
    pushHistory();
    // Layout in a tree structure
    const triggerNode = nodes.find((n) => n.type === 'TRIGGER');
    if (!triggerNode) return;

    const visited = new Set<string>();
    const nodeLevels: { [id: string]: number } = {};

    const assignLevels = (nodeId: string, level: number) => {
      visited.add(nodeId);
      nodeLevels[nodeId] = Math.max(nodeLevels[nodeId] || 0, level);

      const outEdges = edges.filter((e) => e.fromNodeId === nodeId);
      outEdges.forEach((e) => {
        if (!visited.has(e.toNodeId)) {
          assignLevels(e.toNodeId, level + 1);
        }
      });
    };

    assignLevels(triggerNode.id, 0);

    // Group nodes by level
    const levelsMap: { [level: number]: string[] } = {};
    nodes.forEach((n) => {
      const lvl = nodeLevels[n.id] ?? 0;
      if (!levelsMap[lvl]) levelsMap[lvl] = [];
      levelsMap[lvl].push(n.id);
    });

    const updatedNodes = nodes.map((node) => {
      const lvl = nodeLevels[node.id] ?? 0;
      const nodesAtLevel = levelsMap[lvl] || [node.id];
      const indexAtLevel = nodesAtLevel.indexOf(node.id);
      const totalAtLevel = nodesAtLevel.length;

      const spacingX = 300;
      const startX = 420 - ((totalAtLevel - 1) * spacingX) / 2;
      const x = startX + indexAtLevel * spacingX;
      const y = 60 + lvl * 170;

      return { ...node, x, y };
    });

    setNodes(updatedNodes);
  };

  // Node Dragging Handling
  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    if (e.button !== 0) return;
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;

    setDraggedNodeId(nodeId);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      nodeX: node.x,
      nodeY: node.y,
    };
  };

  // Drag and Drop from sidebar palette onto canvas
  const handleCanvasDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();

    let nodeType: CanvasNodeType | null = null;
    try {
      const jsonStr = e.dataTransfer.getData('application/json');
      if (jsonStr) {
        const parsed = JSON.parse(jsonStr);
        if (parsed.type) nodeType = parsed.type;
      }
    } catch {}

    if (!nodeType) {
      const plain = (e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text')) as CanvasNodeType;
      if (plain) nodeType = plain;
    }

    if (!nodeType) return;

    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();

    // Convert mouse client coordinates to canvas world coordinates
    const dropX = Math.round((e.clientX - rect.left - pan.x) / zoom);
    const dropY = Math.round((e.clientY - rect.top - pan.y) / zoom);

    pushHistory();
    const visuals = getNodeVisuals(nodeType);
    const newId = `node-${Date.now()}`;
    const newNode = {
      ...createNode(nodeType, { x: dropX - 128, y: dropY - 40 }, newId),
      title: visuals.defaultTitle,
    };

    setNodes((prev) => [...prev, newNode]);
    setSelectedNodeId(newId);
    setIsDirty(true);
  };

  // Canvas Pan Handling
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    // If currently drawing an arrow connection, cancel it on background click
    if (connectingFrom) {
      setConnectingFrom(null);
      return;
    }

    // Only pan if left click on canvas background
    if (e.button !== 0) return;
    setIsPanning(true);
    panStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    setSelectedNodeId(null);
  };

  // Mouse move and mouse up listeners
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // Track mouse in canvas coordinates for arrow drawing
      if (canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        setMouseCanvasPos({
          x: Math.round((e.clientX - rect.left - pan.x) / zoom),
          y: Math.round((e.clientY - rect.top - pan.y) / zoom),
        });
      }

      if (draggedNodeId && dragStartRef.current) {
        // Work out the position now, while the drag is live. The setNodes updater
        // runs later; on a fast drag mouseup clears dragStartRef before it does,
        // so reading the ref inside the updater threw and crashed the page.
        const start = dragStartRef.current;
        const x = Math.round(start.nodeX + (e.clientX - start.mouseX) / zoom);
        const y = Math.round(start.nodeY + (e.clientY - start.mouseY) / zoom);

        setNodes((prev) => prev.map((n) => (n.id === draggedNodeId ? { ...n, x, y } : n)));
        setIsDirty(true);
      } else if (isPanning && panStartRef.current) {
        const dx = e.clientX - panStartRef.current.mouseX;
        const dy = e.clientY - panStartRef.current.mouseY;
        setPan({
          x: panStartRef.current.panX + dx,
          y: panStartRef.current.panY + dy,
        });
      }
    };

    const handleMouseUp = () => {
      setDraggedNodeId(null);
      dragStartRef.current = null;
      setIsPanning(false);
      panStartRef.current = null;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp, true);
    window.addEventListener('pointerup', handleMouseUp, true);
    window.addEventListener('blur', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp, true);
      window.removeEventListener('pointerup', handleMouseUp, true);
      window.removeEventListener('blur', handleMouseUp);
    };
  }, [draggedNodeId, isPanning, zoom]);

  // Zoom controls
  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.15, 2.0));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 0.15, 0.4));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Canvas Mouse Wheel for Zoom
  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.05 : 0.95;
      setZoom((z) => Math.min(Math.max(z * zoomFactor, 0.4), 2.0));
    }
  };

  // Calculate coordinates for SVG Bezier connection curves on all sides and branches
  const getPortCoordinates = (
    nodeId: string,
    side: string = 'bottom'
  ) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return { x: 0, y: 0 };

    const nodeWidth = 256;
    const isBranch = isBranchNode(node.type);
    const nodeHeight = isBranch ? 154 : 96;

    if (side === 'top') {
      return { x: node.x + nodeWidth / 2, y: node.y };
    }
    if (side === 'bottom') {
      return { x: node.x + nodeWidth / 2, y: node.y + nodeHeight };
    }
    if (side === 'left') {
      return { x: node.x, y: node.y + (isBranch ? 40 : nodeHeight / 2) };
    }
    if (side === 'right') {
      return { x: node.x + nodeWidth, y: node.y + (isBranch ? 40 : nodeHeight / 2) };
    }

    // Branch ports:
    // Two branches (Filter Yes/No, A/B Test A/B)
    if (side === 'yes' || side === 'a') {
      return { x: node.x + 64, y: node.y + nodeHeight };
    }
    if (side === 'no' || side === 'b') {
      return { x: node.x + 192, y: node.y + nodeHeight };
    }
    // Three branches (List Status)
    if (side === 'not_in_list') {
      return { x: node.x + 43, y: node.y + nodeHeight };
    }
    if (side === 'active') {
      return { x: node.x + 128, y: node.y + nodeHeight };
    }
    if (side === 'non_active') {
      return { x: node.x + 213, y: node.y + nodeHeight };
    }

    // Default fallback
    return { x: node.x + nodeWidth / 2, y: node.y + nodeHeight };
  };

  const handleStartConnection = (fromNodeId: string, side: string) => {
    setConnectingFrom({ nodeId: fromNodeId, side });
  };

  const handleEndConnection = (toNodeId: string, side: string = 'top') => {
    if (!connectingFrom) return;
    if (connectingFrom.nodeId === toNodeId) {
      setConnectingFrom(null);
      return;
    }

    pushHistory();

    const newEdge: CanvasEdgeData = {
      id: `edge-${Date.now()}`,
      fromNodeId: connectingFrom.nodeId,
      fromPortId: connectingFrom.side,
      toNodeId,
      toPortId: side,
    };

    setEdges((prev) => [
      ...prev.filter(
        (e) =>
          !(
            e.fromNodeId === connectingFrom.nodeId &&
            e.fromPortId === connectingFrom.side &&
            e.toNodeId === toNodeId
          )
      ),
      newEdge,
    ]);

    setConnectingFrom(null);
    setIsDirty(true);
  };

  const handleDeleteEdge = (edgeId: string) => {
    pushHistory();
    setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    setIsDirty(true);
  };

  const handleDisconnectSide = (nodeId: string, side: string) => {
    pushHistory();
    setEdges((prev) =>
      prev.filter((e) => {
        const isFrom = e.fromNodeId === nodeId && (e.fromPortId === side || (!e.fromPortId && side === 'bottom'));
        const isTo = e.toNodeId === nodeId && (e.toPortId === side || (!e.toPortId && side === 'top'));
        return !isFrom && !isTo;
      })
    );
    setIsDirty(true);
  };

  // Save Automation (PUT to /api/automations/[id])
  const handleSave = async () => {
    setSaving(true);
    setSaveSuccess(false);

    try {
      // The server compiles the canvas into executor steps (lib/workflows/graph.ts).
      const payload = {
        name: automationName,
        status,
        triggerConfig: {
          canvasNodes: nodes,
          canvasEdges: edges,
          exitOnReply,
          listId: selectedListId,
          zoom,
          pan,
        },
      };

      const res = await fetch(`/api/automations/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success) {
        setIsDirty(false);
        setSaveSuccess(true);
        if (Array.isArray(data.warnings) && data.warnings.length > 0) {
          toast.warning('Saved, but check these connections', {
            description: data.warnings.join(' · '),
            duration: 10000,
          });
        }
        setTimeout(() => setSaveSuccess(false), 2500);
      } else {
        toast.error(data.error || 'Failed to save automation');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error saving automation');
    } finally {
      setSaving(false);
    }
  };

  // Run Test trigger
  const handleRunTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(`/api/automations/webhook/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'test@example.com',
          firstName: 'Alex',
          event: 'manual_canvas_test',
        }),
      });
      const data = await res.json();
      setTestResult(data);
      if (data.success) toast.success('Test trigger ran successfully');
      else toast.error('Test trigger failed', { description: data.error });
    } catch (err: any) {
      toast.error(err.message || 'Test trigger failed');
    } finally {
      setTesting(false);
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col h-full w-full max-w-full overflow-hidden bg-slate-100 select-none font-sans">
      {/* 1. TOP HEADER (Exact Screenshot Layout) */}
      <header className="h-14 bg-white border-b border-slate-200/90 px-4 sm:px-6 flex items-center justify-between z-30 shrink-0 w-full">
        {/* Left: Title + Unsaved Changes Indicator */}
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-sm font-bold text-slate-900 tracking-tight truncate">
            Create Automation
          </h1>
          {isDirty ? (
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium shrink-0">
              <span className="w-2 h-2 rounded-full bg-amber-500 inline-block animate-pulse" />
              <span>Unsaved changes</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-xs text-slate-400 font-normal shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-300 inline-block" />
              <span>{saveSuccess ? 'Changes saved!' : 'All changes saved'}</span>
            </div>
          )}
        </div>

        {/* Right: Undo, Redo, Cancel, Create/Save Button */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Undo */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            title="Undo"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {/* Redo */}
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            title="Redo"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          {/* Test Trigger Button */}
          <button
            type="button"
            onClick={handleRunTest}
            disabled={testing}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-all"
            title="Test Trigger Workflow"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 text-emerald-600 fill-emerald-600" />}
            <span>Test</span>
          </button>

          {/* Cancel */}
          <Link
            href="/automations"
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg shadow-2xs transition-all active:scale-95"
          >
            Cancel
          </Link>

          {/* Create / Save (Vibrant Purple matching screenshot) */}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-1.5 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg shadow-sm shadow-purple-600/20 transition-all active:scale-95 disabled:opacity-50 shrink-0"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : saveSuccess ? (
              <Check className="w-3.5 h-3.5" />
            ) : null}
            <span>{saveSuccess ? 'Saved' : 'Create'}</span>
          </button>
        </div>
      </header>

      {/* 2. SUBHEADER: Controls Bar (Name, List, Exit on Reply) */}
      <div className="h-14 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between sm:justify-start gap-4 sm:gap-8 z-20 shrink-0 text-xs text-slate-700 overflow-x-auto w-full">
        {/* * Name : [Enter automation name] */}
        <div className="flex items-center gap-2">
          <label className="font-medium text-slate-700 whitespace-nowrap">
            <span className="text-rose-500 font-bold mr-0.5">*</span>Name :
          </label>
          <input
            type="text"
            value={automationName}
            onChange={(e) => {
              setAutomationName(e.target.value);
              setIsDirty(true);
            }}
            placeholder="Enter automation name"
            className="w-56 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all placeholder:text-slate-400"
          />
        </div>

        {/* List : [Select list] */}
        <div className="flex items-center gap-2">
          <label className="font-medium text-slate-700 whitespace-nowrap">
            List :
          </label>
          <div className="relative">
            <select
              value={selectedListId}
              onChange={(e) => {
                setSelectedListId(e.target.value);
                setIsDirty(true);
              }}
              className="appearance-none w-44 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all pr-8 text-slate-800"
            >
              <option value="">Select list</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Exit on reply ⓘ: [Switch] */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 font-medium text-slate-700">
            <span>Exit on reply</span>
            <div className="relative group/info cursor-help">
              <Info className="w-3.5 h-3.5 text-slate-400" />
              <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 hidden group-hover/info:block w-48 p-2 bg-slate-900 text-white text-[11px] rounded-lg shadow-lg z-50 pointer-events-none">
                Automatically stops this automation sequence for any contact who replies to an email.
              </div>
            </div>
            <span>:</span>
          </div>

          <button
            type="button"
            onClick={() => {
              setExitOnReply(!exitOnReply);
              setIsDirty(true);
            }}
            className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
              exitOnReply ? 'bg-purple-600' : 'bg-slate-300'
            }`}
          >
            <div
              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                exitOnReply ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 3. MAIN WORKSPACE: Sidebar + Canvas + Config Drawer */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Sidebar: Nodes Palette */}
        <NodePalette onAddNode={handleAddNode} />

        {/* Center: Canvas Viewport */}
        <main
          ref={canvasRef}
          onMouseDown={handleCanvasMouseDown}
          onMouseUp={() => {
            setDraggedNodeId(null);
            dragStartRef.current = null;
            setIsPanning(false);
            panStartRef.current = null;
          }}
          onWheel={handleWheel}
          onDragOver={handleCanvasDragOver}
          onDrop={handleCanvasDrop}
          className={`flex-1 relative overflow-hidden bg-[#fafafa] cursor-grab active:cursor-grabbing select-none`}
          style={{
            backgroundImage: `radial-gradient(circle, #cbd5e1 1.2px, transparent 1.2px)`,
            backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
        >
          {/* Zoom / Pan / Layout Toolbar */}
          <CanvasToolbar
            zoom={zoom}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetView={handleResetView}
            onAutoLayout={handleAutoLayout}
          />

          {/* Minimap Thumbnail */}
          <Minimap nodes={nodes} selectedNodeId={selectedNodeId} />

          {/* Canvas Transform Container */}
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
          >
            {/* SVG Connecting Bezier Lines */}
            <svg
              className="absolute top-0 left-0 w-[4000px] h-[4000px] overflow-visible pointer-events-none"
            >
              <defs>
                <marker
                  id="arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#7c3aed" />
                </marker>
              </defs>

              {/* Existing Edges */}
              {edges.map((edge) => {
                const start = getPortCoordinates(edge.fromNodeId, edge.fromPortId || 'bottom');
                const end = getPortCoordinates(edge.toNodeId, edge.toPortId || 'top');

                if (!start.x || !end.x) return null;

                const dist = Math.hypot(end.x - start.x, end.y - start.y);
                const curvature = Math.min(Math.max(dist * 0.4, 30), 120);

                let cp1X = start.x;
                let cp1Y = start.y;
                const fromSide = edge.fromPortId || 'bottom';
                if (fromSide === 'bottom') cp1Y += curvature;
                else if (fromSide === 'top') cp1Y -= curvature;
                else if (fromSide === 'right') cp1X += curvature;
                else if (fromSide === 'left') cp1X -= curvature;
                else cp1Y += curvature;

                let cp2X = end.x;
                let cp2Y = end.y;
                const toSide = edge.toPortId || 'top';
                if (toSide === 'top') cp2Y -= curvature;
                else if (toSide === 'bottom') cp2Y += curvature;
                else if (toSide === 'left') cp2X -= curvature;
                else if (toSide === 'right') cp2X += curvature;
                else cp2Y -= curvature;

                const pathD = `M ${start.x} ${start.y} C ${cp1X} ${cp1Y}, ${cp2X} ${cp2Y}, ${end.x} ${end.y}`;
                const midX = Math.round((start.x + end.x) / 2);
                const midY = Math.round((start.y + end.y) / 2);

                return (
                  <g key={edge.id} className="group/edge pointer-events-auto cursor-pointer">
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#7c3aed"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      markerEnd="url(#arrow)"
                      className="transition-colors group-hover/edge:stroke-rose-500"
                    />
                    {/* Wide transparent click target to trigger hover */}
                    <path
                      d={pathD}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="20"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteEdge(edge.id);
                      }}
                      className="cursor-pointer"
                    />
                    {/* Visible Delete Icon Button on Hover */}
                    <g
                      className="opacity-0 group-hover/edge:opacity-100 transition-opacity cursor-pointer pointer-events-auto"
                      style={{ transformOrigin: `${midX}px ${midY}px` }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteEdge(edge.id);
                      }}
                    >
                      <title>Click to delete connection</title>
                      <circle
                        cx={midX}
                        cy={midY}
                        r="11"
                        fill="#ef4444"
                        className="shadow-md hover:scale-115 transition-transform"
                      />
                      <line
                        x1={midX - 3.5}
                        y1={midY - 3.5}
                        x2={midX + 3.5}
                        y2={midY + 3.5}
                        stroke="white"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <line
                        x1={midX + 3.5}
                        y1={midY - 3.5}
                        x2={midX - 3.5}
                        y2={midY + 3.5}
                        stroke="white"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </g>

                    {/* Branch badge pill on the connection line */}
                    {['yes', 'no', 'a', 'b', 'not_in_list', 'active', 'non_active'].includes(edge.fromPortId || '') && (
                      <g
                        transform={`translate(${midX}, ${midY})`}
                        className="pointer-events-none select-none group-hover/edge:opacity-0 transition-opacity"
                      >
                        <rect
                          x={-18}
                          y={-10}
                          width={36}
                          height={20}
                          rx={10}
                          fill="white"
                          stroke={
                            edge.fromPortId === 'yes' || edge.fromPortId === 'active'
                              ? '#10b981'
                              : edge.fromPortId === 'no'
                              ? '#f43f5e'
                              : edge.fromPortId === 'a'
                              ? '#6366f1'
                              : edge.fromPortId === 'b'
                              ? '#a855f7'
                              : '#64748b'
                          }
                          strokeWidth="1.5"
                          className="shadow-xs"
                        />
                        <text
                          x={0}
                          y={3.5}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="700"
                          fill={
                            edge.fromPortId === 'yes' || edge.fromPortId === 'active'
                              ? '#047857'
                              : edge.fromPortId === 'no'
                              ? '#be123c'
                              : edge.fromPortId === 'a'
                              ? '#4338ca'
                              : edge.fromPortId === 'b'
                              ? '#7e22ce'
                              : '#475569'
                          }
                        >
                          {edge.fromPortId === 'yes'
                            ? 'YES'
                            : edge.fromPortId === 'no'
                            ? 'NO'
                            : edge.fromPortId === 'a'
                            ? 'A'
                            : edge.fromPortId === 'b'
                            ? 'B'
                            : edge.fromPortId?.toUpperCase()}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Active Connecting Arrow Line (following cursor) */}
              {connectingFrom && (
                <g>
                  {(() => {
                    const start = getPortCoordinates(connectingFrom.nodeId, connectingFrom.side);
                    const end = mouseCanvasPos;
                    const dist = Math.hypot(end.x - start.x, end.y - start.y);
                    const curvature = Math.min(Math.max(dist * 0.4, 20), 90);

                    let cp1X = start.x;
                    let cp1Y = start.y;
                    if (connectingFrom.side === 'bottom') cp1Y += curvature;
                    else if (connectingFrom.side === 'top') cp1Y -= curvature;
                    else if (connectingFrom.side === 'right') cp1X += curvature;
                    else if (connectingFrom.side === 'left') cp1X -= curvature;
                    else cp1Y += curvature;

                    const cp2X = end.x;
                    const cp2Y = end.y - curvature * 0.4;

                    const pathD = `M ${start.x} ${start.y} C ${cp1X} ${cp1Y}, ${cp2X} ${cp2Y}, ${end.x} ${end.y}`;

                    return (
                      <path
                        d={pathD}
                        fill="none"
                        stroke="#7c3aed"
                        strokeWidth="2.5"
                        strokeDasharray="6,4"
                        markerEnd="url(#arrow)"
                        className="animate-pulse"
                      />
                    );
                  })()}
                </g>
              )}
            </svg>

            {/* Draggable Interactive Nodes */}
            <div className="pointer-events-auto">
              {nodes.map((node) => {
                const connectedSides: Record<string, boolean> = {
                  top: edges.some(
                    (e) =>
                      (e.toNodeId === node.id && (e.toPortId === 'top' || !e.toPortId)) ||
                      (e.fromNodeId === node.id && e.fromPortId === 'top')
                  ),
                  bottom: edges.some(
                    (e) =>
                      (e.fromNodeId === node.id && (e.fromPortId === 'bottom' || !e.fromPortId)) ||
                      (e.toNodeId === node.id && e.toPortId === 'bottom')
                  ),
                  left: edges.some(
                    (e) =>
                      (e.fromNodeId === node.id && e.fromPortId === 'left') ||
                      (e.toNodeId === node.id && e.toPortId === 'left')
                  ),
                  right: edges.some(
                    (e) =>
                      (e.fromNodeId === node.id && e.fromPortId === 'right') ||
                      (e.toNodeId === node.id && e.toPortId === 'right')
                  ),
                };

                // Add branch port connections
                for (const e of edges) {
                  if (e.fromNodeId === node.id && e.fromPortId) {
                    connectedSides[e.fromPortId] = true;
                  }
                }

                return (
                  <CanvasNode
                    key={node.id}
                    node={node}
                    isSelected={node.id === selectedNodeId}
                    onSelect={(id) => setSelectedNodeId(id)}
                    onDelete={handleDeleteNode}
                    onStartConnection={handleStartConnection}
                    onEndConnection={handleEndConnection}
                    onDisconnectSide={handleDisconnectSide}
                    connectedSides={connectedSides}
                    onQuickAdd={handleQuickAdd}
                    onMouseDown={handleNodeMouseDown}
                    isConnecting={!!connectingFrom}
                  />
                );
              })}
            </div>
          </div>

          {/* Floating Connecting Helper Banner */}
          {connectingFrom && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 bg-purple-600 text-white text-xs font-semibold rounded-full shadow-lg flex items-center gap-2 pointer-events-auto animate-in slide-in-from-top-2">
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
              <span>Click or release on any box to connect arrow</span>
              <button
                type="button"
                onClick={() => setConnectingFrom(null)}
                className="ml-2 text-purple-200 hover:text-white font-bold"
              >
                ✕ Cancel
              </button>
            </div>
          )}

          {/* Quick-Add dialog (when clicking "+" on an output port) */}
          <Modal
            open={!!quickAddPort}
            onClose={() => setQuickAddPort(null)}
            title="Add next step"
            icon={<Plus />}
            size="sm"
          >
            <ModalBody>
              <div className="grid grid-cols-2 gap-2">
                {PALETTE_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => handleSelectQuickAddType(item.type)}
                      className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-slate-100 hover:border-purple-300 hover:bg-purple-50/50 transition-all text-center group"
                    >
                      <div className={`p-1.5 rounded-lg ${item.color} group-hover:scale-110 transition-transform`} aria-hidden="true">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-700">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </ModalBody>
          </Modal>
        </main>

        {/* Right Flyout: Node Configuration Drawer */}
        {selectedNode && (
          <NodeConfigDrawer
            node={selectedNode}
            onClose={() => setSelectedNodeId(null)}
            onUpdate={handleUpdateNode}
            lists={lists}
            workflowId={id}
            lastWebhookData={lastWebhookData}
            templates={templates}
            onRefreshTemplates={fetchWorkflowAndLists}
          />
        )}
      </div>
    </div>
  );
}
