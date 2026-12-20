import { WorldObservation, EntityDescription, VisualObservation } from './Perception';
import { ActionResult } from './Actions';
import { Agent } from './Agent';
import { WorldModel } from '../world/WorldModel';

/**
 * Transport-independent tool-call surface (§0, §5.2). The external runtime
 * issues calls against this single surface; the schema is stable and the tool
 * list grows one at a time. The agent interacts via tools, never by reaching
 * into Three.js (§1.3).
 */

export type ToolName =
  | 'observe'
  | 'inspect'
  | 'capture_view'
  | 'move_to'
  | 'look_at'
  | 'approach'
  | 'interact';

export interface AgentToolCall {
  tool: ToolName;
  args: Record<string, unknown>;
  session?: string;
}

export interface AgentToolResult {
  ok: boolean;
  tool: ToolName;
  result: unknown; // WorldObservation | EntityDescription | ActionResult | VisualObservation
  error?: string;
}

export interface ToolDispatcher {
  dispatch(call: AgentToolCall): Promise<AgentToolResult>;
}

export async function dispatchTool(
  tool: ToolName,
  args: Record<string, unknown>,
  agent: Agent,
  world: WorldModel,
  perception: { observe: (id: string) => Promise<WorldObservation>; inspect: (id: string) => Promise<EntityDescription>; captureView: (id: string) => Promise<VisualObservation> },
  actions: { moveTo: (p: { x: number; y: number; z: number }) => Promise<ActionResult>; lookAt: (id: string) => Promise<ActionResult>; approach: (id: string) => Promise<ActionResult>; interact: (id: string, action: string) => Promise<ActionResult> },
  session?: string,
): AgentToolResult {
  const base = { ok: false, tool, result: undefined };
  switch (tool) {
    case 'observe': {
      const id = String(args.agentId ?? args.observerId);
      return { ...base, ok: true, result: await perception.observe(id) };
    }
    case 'inspect': {
      const id = String(args.entityId);
      return { ...base, ok: true, result: await perception.inspect(id) };
    }
    case 'capture_view': {
      const id = String(args.agentId ?? args.observerId);
      return { ...base, ok: true, result: await perception.captureView(id) };
    }
    case 'move_to': {
      const p = { x: Number(args.x), y: Number(args.y), z: Number(args.z) };
      return { ...base, ok: true, result: await actions.moveTo(p) };
    }
    case 'look_at': {
      const id = String(args.entityId);
      return { ...base, ok: true, result: await actions.lookAt(id) };
    }
    case 'approach': {
      const id = String(args.entityId);
      return { ...base, ok: true, result: await actions.approach(id) };
    }
    case 'interact': {
      const id = String(args.entityId);
      const action = String(args.action);
      return { ...base, ok: true, result: await actions.interact(id, action) };
    }
    default:
      return { ...base, error: `Unknown tool: ${tool}` };
  }
}

export function createToolDispatcher(
  agent: Agent,
  world: WorldModel,
  perception: {
    observe: (id: string) => Promise<WorldObservation>;
    inspect: (id: string) => Promise<EntityDescription>;
    captureView: (id: string) => Promise<VisualObservation>;
  },
  actions: {
    moveTo: (p: { x: number; y: number; z: number }) => Promise<ActionResult>;
    lookAt: (id: string) => Promise<ActionResult>;
    approach: (id: string) => Promise<ActionResult>;
    interact: (id: string, action: string) => Promise<ActionResult>;
  },
): ToolDispatcher {
  return {
    dispatch: async (call: AgentToolCall): Promise<AgentToolResult> =>
      dispatchTool(call.tool, call.args, agent, world, perception, actions, call.session),
  };
}