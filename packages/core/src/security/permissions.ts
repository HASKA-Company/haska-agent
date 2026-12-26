import crypto from 'node:crypto';
import type {
  ApprovalDecision,
  ApprovalHandler,
  ApprovalRequest,
  PermissionMode,
  ToolDefinition,
} from '../types/index.js';
import { classifyCommand } from './command-policy.js';
import { validatePathAccess } from './path-guard.js';

export interface PermissionEvaluation {
  allowed: boolean;
  requiresApproval: boolean;
  isDestructive: boolean;
  reason: string;
  targetPaths?: string[];
}

export class PermissionEngine {
  private readonly sessionApprovals = new Set<string>();

  public clearSessionApprovals(): void {
    this.sessionApprovals.clear();
  }

  public evaluate(
    tool: ToolDefinition,
    args: Record<string, unknown>,
    mode: PermissionMode,
    workspaceRoot: string,
  ): PermissionEvaluation {
    // 1. Validate filesystem paths if tool operates on paths.
    const pathArgs = this.extractPathArguments(tool.name, args);
    const accessType = this.getPathAccessType(tool.name);
    for (const candidate of pathArgs) {
      const check = validatePathAccess(candidate, workspaceRoot, mode, accessType);
      if (!check.allowed) {
        return {
          allowed: false,
          requiresApproval: false,
          isDestructive: check.isSensitive || accessType === 'delete',
          reason: check.reason ?? 'Path access denied.',
          targetPaths: pathArgs,
        };
      }
    }

    // 2. Plan & read tools are always allowed across modes.
    if (tool.riskCategory === 'plan') {
      return {
        allowed: true,
        requiresApproval: false,
        isDestructive: false,
        reason: 'Planning updates are allowed in all modes.',
      };
    }

    if (tool.riskCategory === 'read') {
      return {
        allowed: true,
        requiresApproval: false,
        isDestructive: false,
        reason: 'Read-only inspection inside authorized boundary.',
        targetPaths: pathArgs,
      };
    }

    // 3. Enforce hard mode restrictions for Read Only and Plan modes.
    if (mode === 'read_only' || mode === 'plan') {
      // Allow read-only subagent exploration in plan mode only if explicitly read-scoped.
      if (tool.riskCategory === 'shell' && typeof args.command === 'string') {
        const cls = classifyCommand(args.command);
        if (cls.risk === 'read' && !cls.blockedByDefault) {
          return {
            allowed: true,
            requiresApproval: true,
            isDestructive: false,
            reason: `Read-only command requires explicit confirmation in ${mode} mode.`,
          };
        }
      }
      return {
        allowed: false,
        requiresApproval: false,
        isDestructive: tool.riskCategory === 'destructive',
        reason: `Tool "${tool.name}" (${tool.riskCategory}) is blocked in "${mode}" mode. Switch to Workspace, Auto Approve, or Full Access to execute actions.`,
        targetPaths: pathArgs,
      };
    }

    // 4. Desktop computer use requires explicit Full Access mode.
    if (tool.riskCategory === 'desktop') {
      if (mode !== 'full_access') {
        return {
          allowed: false,
          requiresApproval: false,
          isDestructive: false,
          reason: 'Desktop Computer Use requires explicit Full Access permission mode.',
        };
      }
      const isAction = tool.name === 'desktop_action';
      return {
        allowed: true,
        requiresApproval: isAction,
        isDestructive: false,
        reason: isAction
          ? 'Desktop UI input action requires confirmation.'
          : 'Desktop read/screenshot allowed in Full Access mode.',
      };
    }

    // 5. Shell command policy enforcement across workspace, auto_approve, full_access.
    if (tool.riskCategory === 'shell' && typeof args.command === 'string') {
      const cls = classifyCommand(args.command);
      if (cls.blockedByDefault) {
        return {
          allowed: false,
          requiresApproval: false,
          isDestructive: true,
          reason: cls.reason,
        };
      }

      if (cls.risk === 'destructive') {
        return {
          allowed: true,
          requiresApproval: true,
          isDestructive: true,
          reason: cls.reason,
        };
      }

      if (cls.risk === 'read') {
        return {
          allowed: true,
          requiresApproval: mode === 'workspace',
          isDestructive: false,
          reason: cls.reason,
        };
      }

      if (cls.risk === 'network') {
        return {
          allowed: true,
          requiresApproval: mode !== 'full_access',
          isDestructive: false,
          reason: cls.reason,
        };
      }

      // Standard write/build/test shell command
      return {
        allowed: true,
        requiresApproval: mode === 'workspace',
        isDestructive: false,
        reason: cls.reason,
      };
    }

    // 6. Destructive file operations (e.g., delete_file) always require confirmation unless already approved once.
    if (tool.riskCategory === 'destructive') {
      return {
        allowed: true,
        requiresApproval: true,
        isDestructive: true,
        reason: `Irreversible operation "${tool.name}" requires explicit confirmation.`,
        targetPaths: pathArgs,
      };
    }

    // 7. Workspace write/edit operations.
    if (tool.riskCategory === 'write') {
      return {
        allowed: true,
        requiresApproval: mode === 'workspace',
        isDestructive: false,
        reason:
          mode === 'workspace'
            ? 'File modification requires confirmation in Workspace mode.'
            : `File modification auto-approved in "${mode}" mode.`,
        targetPaths: pathArgs,
      };
    }

    // 8. Browser, MCP, Network, Subagent operations.
    if (tool.riskCategory === 'browser' || tool.riskCategory === 'network' || tool.riskCategory === 'mcp') {
      return {
        allowed: true,
        requiresApproval: mode !== 'full_access',
        isDestructive: false,
        reason: `${tool.riskCategory.toUpperCase()} operation "${tool.name}" requires approval in "${mode}" mode.`,
      };
    }

    if (tool.riskCategory === 'subagent') {
      return {
        allowed: true,
        requiresApproval: mode === 'workspace',
        isDestructive: false,
        reason: 'Subagent delegation inherits current workspace and permission limits.',
      };
    }

    return {
      allowed: true,
      requiresApproval: true,
      isDestructive: false,
      reason: `Tool "${tool.name}" requires explicit approval.`,
    };
  }

  public async authorize(
    tool: ToolDefinition,
    args: Record<string, unknown>,
    mode: PermissionMode,
    workspaceRoot: string,
    approvalHandler?: ApprovalHandler,
    onApprovalRequired?: (req: ApprovalRequest) => void,
  ): Promise<{ authorized: boolean; reason: string; isDestructive: boolean }> {
    const evalResult = this.evaluate(tool, args, mode, workspaceRoot);
    if (!evalResult.allowed) {
      return {
        authorized: false,
        reason: evalResult.reason,
        isDestructive: evalResult.isDestructive,
      };
    }

    if (!evalResult.requiresApproval) {
      return {
        authorized: true,
        reason: evalResult.reason,
        isDestructive: evalResult.isDestructive,
      };
    }

    // Destructive actions NEVER use sticky session approvals — always confirm each destructive action.
    const approvalKey = `${mode}:${tool.name}`;
    if (!evalResult.isDestructive && this.sessionApprovals.has(approvalKey)) {
      return {
        authorized: true,
        reason: `Approved for session (${tool.name}).`,
        isDestructive: false,
      };
    }

    if (!approvalHandler) {
      return {
        authorized: false,
        reason: `Approval required for "${tool.name}" (${evalResult.reason}), but no interactive approval handler is active.`,
        isDestructive: evalResult.isDestructive,
      };
    }

    const request: ApprovalRequest = {
      id: crypto.randomUUID(),
      toolName: tool.name,
      riskCategory: tool.riskCategory,
      reason: evalResult.reason,
      arguments: args,
      isDestructive: evalResult.isDestructive,
      targetPaths: evalResult.targetPaths,
    };

    onApprovalRequired?.(request);
    const decision: ApprovalDecision = await approvalHandler(request);

    if (decision === 'allow_session' && !evalResult.isDestructive) {
      this.sessionApprovals.add(approvalKey);
      return { authorized: true, reason: 'User approved for session.', isDestructive: false };
    }
    if (decision === 'allow_once' || decision === 'allow_session') {
      return {
        authorized: true,
        reason: 'User approved once.',
        isDestructive: evalResult.isDestructive,
      };
    }
    return {
      authorized: false,
      reason: `User denied execution of "${tool.name}".`,
      isDestructive: evalResult.isDestructive,
    };
  }

  private extractPathArguments(toolName: string, args: Record<string, unknown>): string[] {
    const keys = ['path', 'file_path', 'directory', 'dir', 'cwd', 'output_path'];
    const found: string[] = [];
    for (const k of keys) {
      const val = args[k];
      if (typeof val === 'string' && val.trim().length > 0) {
        found.push(val);
      }
    }
    // For run_command without explicit cwd, workspaceRoot is used directly by the tool.
    void toolName;
    return found;
  }

  private getPathAccessType(toolName: string): 'read' | 'write' | 'delete' {
    if (toolName === 'delete_file') return 'delete';
    if (
      toolName === 'write_file' ||
      toolName === 'edit_file' ||
      toolName === 'browser_screenshot' ||
      toolName === 'desktop_screenshot'
    ) {
      return 'write';
    }
    return 'read';
  }
}
