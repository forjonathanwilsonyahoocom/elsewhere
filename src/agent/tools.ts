import { CaptureFormat, SemanticPerception } from './Perception';
import { AgentActions } from './Actions';
import { Vec3 } from '../world/WorldModel';
import { Agent } from './Agent';

/**
 * Transport-independent tool-call surface (§0, §5.2). The external runtime
 * issues calls against this single surface; the schema is stable and the tool
 * list grows one at a time. The agent interacts via tools, never by reaching
 * into Three.js (§1.3).
 */

export type ToolName =
  | 'unknown'
  | 'observe'
  | 'inspect'
  | 'select_perception_stream'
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

export interface AgentToolDispatcher {
  dispatch(call: AgentToolCall): Promise<AgentToolResult>;
}

/**
 * Map a tool name + args to the real implementation.
 *
 * The dispatcher is intentionally simple – it just switches on the
 * `tool` field and forwards the arguments to the corresponding
 * method on either the perception or the action interface.
 *
 * All methods return the `AgentToolResult` shape that the runtime
 * expects.  If a tool is unknown we return a clear error.
 */
function dispatchTool(
  agent: Agent,
  tool: string,
  args: Record<string, unknown>,
  perception: SemanticPerception,
  actions: AgentActions,
): Promise<AgentToolResult> {
  switch (tool) {
    // --- Perception tools ----------------------------------------------------
    case 'observe': {
      // `observe` takes no args
      return perception
        .observe(agent.id)
        .then((res) => ({
          ok: true,
          tool,
          result: res,
        }));
    }

    case 'inspect': {
      const { entityId } = args as { entityId: string };
      return perception
        .inspect(entityId)
        .then((res) => ({
          ok: true,
          tool,
          result: res,
        }));
    }

    case 'select_perception_stream': {
      const { entityId } = args as { entityId: string };
      return agent
        .selectPerceptionStream(entityId)
        .then((res) => ({
          ok: true,
          tool,
          result: res,
        }));
    }

    case 'capture_view': {
      const { format } = args as { format?: CaptureFormat};
      return perception
        .captureView(agent.id, format)
        .then((res) => ({
          ok: true,
          tool,
          result: res,
        }));
    }

    // --- Action tools --------------------------------------------------------
    case 'move_to': {
      const { x, y, z } = args as { x: number; y: number; z: number };
      const pos: Vec3 = { x, y, z };
      return actions
        .moveTo(pos)
        .then((res) => ({
          ok: true,
          tool,
          result: res,
        }));
    }

    case 'look_at': {
      const { entityId } = args as { entityId: string };
      return actions
        .lookAt(entityId)
        .then((res) => ({
          ok: true,
          tool,
          result: res,
        }));
    }

    case 'approach': {
      const { entityId } = args as { entityId: string };
      return actions
        .approach(entityId)
        .then((res) => ({
          ok: true,
          tool,
          result: res,
        }));
    }

    case 'interact': {
      const { entityId, action } = args as { entityId: string; action?: string };
      return actions
        .interact(entityId, action)
        .then((res) => ({
          ok: true,
          tool,
          result: res,
        }));
    }

    // --- Unknown tool ---------------------------------------------------------
    default: {
      return Promise.resolve({
        ok: false,
        tool: "unknown",
        result: undefined,
        error: `Unknown tool "${tool}"`,
      });
    }
  }
}

/**
 * Public factory that produces the dispatcher the runtime talks to.
 */
export function createToolDispatcher(
  agent: Agent,
  perception: SemanticPerception,
  actions: AgentActions,
): AgentToolDispatcher {
  return {
    dispatch: async (call: AgentToolCall): Promise<AgentToolResult> =>
      dispatchTool(agent, call.tool, call.args, perception, actions),
  };
}