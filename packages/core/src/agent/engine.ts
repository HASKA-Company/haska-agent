import crypto from 'node:crypto';
import type {
  AgentEvent,
  ApprovalHandler,
  CanonicalMessage,
  ContentPart,
  HaskaConfig,
  Language,
  PerformanceProfile,
  PermissionMode,
  ProtocolType,
  ProviderConfig,
  ReasoningEffort,
  SessionState,
  ToolCallPart,
  ToolResultPart,
} from '../types/index.js';
import { ProviderClient } from '../providers/client.js';
import { classifyProviderError } from '../providers/errors.js';
import {
  resolveEffectiveReasoningEffort,
  resolveModelCapabilities,
} from '../providers/capabilities.js';
import { estimateTurnCost } from '../providers/pricing.js';
import { AuditLogger } from '../security/audit.js';
import { PermissionEngine } from '../security/permissions.js';
import { sanitizeUntrustedContent } from '../security/prompt-defense.js';
import { detectSecrets, redactText } from '../security/redaction.js';
import { CredentialVault } from '../security/vault.js';
import { HaskaStore } from '../sessions/store.js';
import { compactSessionMessages, computeContextUsage } from '../sessions/compaction.js';
import { createSkillTool, discoverSkills } from '../skills/loader.js';
import { McpManager } from '../mcp/manager.js';
import { createBrowserTools, CdpBrowserSession } from '../tools/browser.js';
import { createDesktopTools } from '../tools/desktop.js';
import { createFilesystemTools } from '../tools/filesystem.js';
import { createPlanningTools } from '../tools/planning.js';
import { ToolRegistry } from '../tools/registry.js';
import { BackgroundTaskManager, createTerminalTools } from '../tools/terminal.js';
import { getProfileSettings } from './profiles.js';
import { buildSystemPrompt } from './prompts.js';

export interface AgentRunOptions {
  sessionId: string;
  userMessage: string;
  images?: Array<{ mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; base64Data: string }>;
  onEvent?: (event: AgentEvent) => void;
  approvalHandler?: ApprovalHandler;
  signal?: AbortSignal;
  /** Internal recursion guard for subagents */
  depth?: number;
  subagentRole?: string;
}

const MAX_SUBAGENT_DEPTH = 2;

export class AgentEngine {
  public readonly store: HaskaStore;
  public readonly vault: CredentialVault;
  public readonly audit: AuditLogger;
  public readonly permissions: PermissionEngine;
  public readonly tools: ToolRegistry;
  public readonly mcp: McpManager;
  public readonly backgroundTasks: BackgroundTaskManager;
  public readonly browser: CdpBrowserSession;
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(options?: {
    haskaHome?: string;
    vaultBackend?: 'auto' | 'file';
  }) {
    this.store = new HaskaStore(options?.haskaHome);
    this.vault = new CredentialVault(this.store.haskaHome, options?.vaultBackend);
    this.audit = new AuditLogger(this.store.haskaHome);
    this.permissions = new PermissionEngine();
    this.tools = new ToolRegistry();
    this.backgroundTasks = new BackgroundTaskManager();

    const cfg = this.store.loadConfig();
    this.mcp = new McpManager(cfg.networkPolicy);
    this.browser = new CdpBrowserSession(cfg.networkPolicy);

    this.registerCoreTools();
  }

  public async init(): Promise<void> {
    await this.store.init();
    const cfg = this.store.loadConfig();
    if (cfg.mcpServers.length > 0) {
      await this.mcp.syncServers(cfg.mcpServers, this.tools);
    }
  }

  public async shutdown(): Promise<void> {
    for (const ctrl of this.activeControllers.values()) {
      ctrl.abort();
    }
    this.activeControllers.clear();
    this.backgroundTasks.stopAll();
    await this.browser.close();
    await this.mcp.disconnectAll(this.tools);
    this.store.close();
  }

  public getConfig(): HaskaConfig {
    return this.store.loadConfig();
  }

  public updateConfig(patch: Partial<HaskaConfig>): HaskaConfig {
    const current = this.store.loadConfig();
    const updated: HaskaConfig = {
      ...current,
      ...patch,
      providers: patch.providers ? { ...current.providers, ...patch.providers } : current.providers,
      networkPolicy: patch.networkPolicy
        ? { ...current.networkPolicy, ...patch.networkPolicy }
        : current.networkPolicy,
    };
    this.store.saveConfig(updated);
    return updated;
  }

  public setProviderConfig(provider: ProviderConfig, apiKey?: string): HaskaConfig {
    const cfg = this.store.loadConfig();
    cfg.providers[provider.id] = provider;
    if (apiKey !== undefined && apiKey.trim().length > 0) {
      this.vault.setKey(provider.id, apiKey.trim());
      this.audit.record({
        category: 'provider',
        action: 'credential_updated',
        outcome: 'info',
        details: { providerId: provider.id, backend: this.vault.getBackendKind() },
      });
    }
    this.store.saveConfig(cfg);
    return cfg;
  }

  public createSession(options: {
    workspaceRoot: string;
    title?: string;
    providerId?: string;
    modelId?: string;
    protocol?: ProtocolType;
    reasoningEffort?: ReasoningEffort;
    performanceProfile?: PerformanceProfile;
    permissionMode?: PermissionMode;
    language?: Language;
  }): SessionState {
    const cfg = this.store.loadConfig();
    const providerId = options.providerId ?? cfg.activeProviderId;
    const provider = cfg.providers[providerId] ?? Object.values(cfg.providers)[0]!;
    const modelId = options.modelId ?? (providerId === cfg.activeProviderId ? cfg.activeModelId : provider.defaultModel);
    const now = new Date().toISOString();

    const session: SessionState = {
      id: `sess_${crypto.randomBytes(6).toString('hex')}`,
      title: options.title || 'New Session',
      workspaceRoot: options.workspaceRoot,
      providerId: provider.id,
      modelId: modelId || provider.defaultModel,
      protocol: options.protocol ?? provider.protocol,
      reasoningEffort: options.reasoningEffort ?? cfg.reasoningEffort,
      performanceProfile: options.performanceProfile ?? cfg.performanceProfile,
      permissionMode: options.permissionMode ?? cfg.permissionMode,
      language: options.language ?? cfg.language,
      messages: [],
      plan: [],
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        hasUnknownCostTurns: false,
        turnCount: 0,
      },
      createdAt: now,
      updatedAt: now,
    };

    this.store.saveSession(session);
    this.audit.record({
      sessionId: session.id,
      category: 'session',
      action: 'session_created',
      outcome: 'info',
      details: {
        workspaceRoot: session.workspaceRoot,
        providerId: session.providerId,
        modelId: session.modelId,
        permissionMode: session.permissionMode,
      },
    });
    return session;
  }

  public updateSessionSettings(
    sessionId: string,
    patch: Partial<
      Pick<
        SessionState,
        | 'title'
        | 'workspaceRoot'
        | 'providerId'
        | 'modelId'
        | 'protocol'
        | 'reasoningEffort'
        | 'performanceProfile'
        | 'permissionMode'
        | 'language'
      >
    >,
  ): SessionState {
    const session = this.store.loadSession(sessionId);
    if (!session) throw new Error(`Session not found: ${sessionId}`);

    const cfg = this.store.loadConfig();
    if (patch.providerId && patch.providerId !== session.providerId) {
      const nextProvider = cfg.providers[patch.providerId];
      if (!nextProvider) throw new Error(`Unknown provider: ${patch.providerId}`);
      session.providerId = nextProvider.id;
      session.protocol = patch.protocol ?? nextProvider.protocol;
      session.modelId = patch.modelId ?? nextProvider.defaultModel;
    } else {
      if (patch.protocol) session.protocol = patch.protocol;
      if (patch.modelId) session.modelId = patch.modelId;
    }

    if (patch.title !== undefined) session.title = patch.title;
    if (patch.workspaceRoot !== undefined) session.workspaceRoot = patch.workspaceRoot;
    if (patch.reasoningEffort !== undefined) session.reasoningEffort = patch.reasoningEffort;
    if (patch.performanceProfile !== undefined) session.performanceProfile = patch.performanceProfile;
    if (patch.permissionMode !== undefined) session.permissionMode = patch.permissionMode;
    if (patch.language !== undefined) session.language = patch.language;

    this.store.saveSession(session);
    this.audit.record({
      sessionId: session.id,
      category: 'session',
      action: 'session_settings_updated',
      outcome: 'info',
      details: patch as Record<string, unknown>,
    });
    return session;
  }

  public compactSession(sessionId: string): {
    compacted: boolean;
    beforeMessages: number;
    afterMessages: number;
  } {
    const session = this.store.loadSession(sessionId);
    if (!session) throw new Error(`Session not found: ${sessionId}`);
    const result = compactSessionMessages(session);
    if (result.compacted) {
      this.store.saveSession(session);
      this.audit.record({
        sessionId,
        category: 'session',
        action: 'context_compacted',
        outcome: 'info',
        details: {
          beforeMessages: result.beforeMessages,
          afterMessages: result.afterMessages,
        },
      });
    }
    return result;
  }

  public cancelSession(sessionId: string): boolean {
    const ctrl = this.activeControllers.get(sessionId);
    if (!ctrl) return false;
    ctrl.abort();
    return true;
  }

  /**
   * Emergency Stop: immediately aborts all active turns, terminates all background
   * task process trees, closes browser sessions, resets sticky session approvals,
   * and optionally reverts default/active permission modes back to safe Workspace mode.
   */
  public async emergencyStop(options?: {
    sessionId?: string;
    revertToSafeMode?: boolean;
  }): Promise<{ abortedSessions: number; stoppedBackgroundTasks: number; revertedToWorkspace: boolean }> {
    const abortedSessions = this.activeControllers.size;
    for (const ctrl of this.activeControllers.values()) {
      ctrl.abort();
    }
    this.activeControllers.clear();

    const runningTasks = this.backgroundTasks.list().filter((t) => t.status === 'running').length;
    this.backgroundTasks.stopAll();
    this.permissions.clearSessionApprovals();
    await this.browser.close().catch(() => {});

    let revertedToWorkspace = false;
    if (options?.revertToSafeMode !== false) {
      this.updateConfig({ permissionMode: 'workspace' });
      if (options?.sessionId) {
        try {
          this.updateSessionSettings(options.sessionId, { permissionMode: 'workspace' });
        } catch {
          // Ignore missing session.
        }
      }
      revertedToWorkspace = true;
    }

    this.audit.record({
      sessionId: options?.sessionId,
      category: 'security',
      action: 'emergency_stop_triggered',
      outcome: 'warning',
      details: { abortedSessions, stoppedBackgroundTasks: runningTasks, revertedToWorkspace },
    });

    return { abortedSessions, stoppedBackgroundTasks: runningTasks, revertedToWorkspace };
  }

  public async runTurn(options: AgentRunOptions): Promise<CanonicalMessage> {
    const session = this.store.loadSession(options.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${options.sessionId}`);
    }

    const emit = (ev: AgentEvent) => options.onEvent?.(ev);
    const depth = options.depth ?? 0;

    // Set up cancellable AbortController linked with any external AbortSignal.
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });
    if (options.signal?.aborted) controller.abort();

    if (depth === 0) {
      this.activeControllers.set(session.id, controller);
    }

    const turnId = `turn_${crypto.randomBytes(5).toString('hex')}`;
    const userParts: ContentPart[] = [{ type: 'text', text: options.userMessage }];
    for (const img of options.images ?? []) {
      userParts.push({ type: 'image', mediaType: img.mediaType, base64Data: img.base64Data });
    }

    if (session.messages.length === 0 && session.title === 'New Session') {
      session.title = options.userMessage.trim().replace(/\s+/g, ' ').slice(0, 64) || 'Session';
    }

    session.messages.push({
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      role: 'user',
      parts: userParts,
      createdAt: new Date().toISOString(),
    });
    this.store.saveSession(session);

    const cfg = this.store.loadConfig();
    const provider = cfg.providers[session.providerId];
    if (!provider) {
      throw new Error(`Configured provider "${session.providerId}" not found.`);
    }

    const effectiveProvider: ProviderConfig = {
      ...provider,
      protocol: session.protocol ?? provider.protocol,
    };

    const apiKey = effectiveProvider.requiresApiKey ? this.vault.getKey(effectiveProvider.id) : null;
    const capabilities = resolveModelCapabilities(
      effectiveProvider.id,
      effectiveProvider.protocol,
      session.modelId,
    );
    const effortResolution = resolveEffectiveReasoningEffort(session.reasoningEffort, capabilities);
    const profile = getProfileSettings(session.performanceProfile);

    if (effortResolution.downgradedFrom) {
      emit({
        type: 'warning',
        code: 'reasoning_effort_adjusted',
        message:
          effortResolution.applied === null
            ? `Model "${session.modelId}" on ${effectiveProvider.protocol} does not support reasoning effort; parameter omitted.`
            : `Requested reasoning effort "${effortResolution.downgradedFrom}" is unsupported by "${session.modelId}"; using "${effortResolution.applied}".`,
      });
    }

    emit({
      type: 'turn_start',
      sessionId: session.id,
      turnId,
      providerId: effectiveProvider.id,
      modelId: session.modelId,
      protocol: effectiveProvider.protocol,
      reasoningEffortApplied: effortResolution.applied,
      profile: session.performanceProfile,
    });

    const client = new ProviderClient({ networkPolicy: cfg.networkPolicy });
    const skills = discoverSkills(session.workspaceRoot, this.store.haskaHome);
    const maxSteps = depth > 0 ? profile.maxSubagentSteps : profile.maxStepsPerTurn;
    const maxOutputTokens = Math.min(
      cfg.tokenBudgetPerTurn ?? profile.maxOutputTokens,
      capabilities.maxOutputTokens,
    );

    let lastAssistantMessage: CanonicalMessage = {
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      role: 'assistant',
      parts: [],
      createdAt: new Date().toISOString(),
      providerId: effectiveProvider.id,
      modelId: session.modelId,
    };
    let stopReason: 'completed' | 'max_steps' | 'cancelled' | 'error' = 'completed';

    try {
      for (let step = 0; step < maxSteps; step++) {
        if (controller.signal.aborted) {
          stopReason = 'cancelled';
          emit({ type: 'cancelled', reason: 'Execution cancelled by user.' });
          break;
        }

        const systemPrompt = buildSystemPrompt({
          workspaceRoot: session.workspaceRoot,
          permissionMode: session.permissionMode,
          language: session.language,
          skills,
          plan: session.plan,
          isSubagent: depth > 0,
          subagentRole: options.subagentRole,
        });

        const contextBefore = computeContextUsage(
          session,
          systemPrompt,
          capabilities.maxContextTokens,
          profile.compactionThresholdRatio,
        );

        if (contextBefore.compactionRecommended) {
          const compacted = compactSessionMessages(session);
          if (compacted.compacted) {
            this.store.saveSession(session);
            emit({
              type: 'compaction',
              beforeMessages: compacted.beforeMessages,
              afterMessages: compacted.afterMessages,
              summaryChars: compacted.summary.length,
            });
          }
        }

        const toolDefs = this.tools
          .listDefinitions()
          .filter((d) => (depth >= MAX_SUBAGENT_DEPTH ? d.name !== 'spawn_subagent' : true));

        const turnResponse = await client.streamTurn({
          provider: effectiveProvider,
          apiKey,
          modelId: session.modelId,
          systemPrompt,
          messages: session.messages,
          tools: toolDefs,
          capabilities,
          reasoningEffort: effortResolution.applied,
          maxOutputTokens,
          signal: controller.signal,
          onTextDelta: (delta) => emit({ type: 'text_delta', text: redactText(delta) }),
          onThinkingDelta: (delta) => emit({ type: 'thinking_delta', text: redactText(delta) }),
        });

        const cost = estimateTurnCost(turnResponse.usage, capabilities);
        session.usage.inputTokens += turnResponse.usage.inputTokens;
        session.usage.outputTokens += turnResponse.usage.outputTokens;
        session.usage.reasoningTokens += turnResponse.usage.reasoningTokens ?? 0;
        session.usage.totalTokens += turnResponse.usage.totalTokens;
        session.usage.turnCount += 1;
        if (cost.estimatedUsd !== null) {
          session.usage.estimatedCostUsd = Number(
            (session.usage.estimatedCostUsd + cost.estimatedUsd).toFixed(6),
          );
        } else {
          session.usage.hasUnknownCostTurns = true;
        }

        const sanitizedParts: ContentPart[] = turnResponse.parts.map((part) => {
          if (part.type === 'text') return { ...part, text: redactText(part.text) };
          if (part.type === 'thinking') return { ...part, thinking: redactText(part.thinking) };
          return part;
        });

        lastAssistantMessage = {
          id: `msg_${crypto.randomBytes(5).toString('hex')}`,
          role: 'assistant',
          parts: sanitizedParts,
          createdAt: new Date().toISOString(),
          providerId: effectiveProvider.id,
          modelId: session.modelId,
          usage: turnResponse.usage,
        };
        session.messages.push(lastAssistantMessage);
        this.store.saveSession(session);

        const contextAfter = computeContextUsage(
          session,
          systemPrompt,
          capabilities.maxContextTokens,
          profile.compactionThresholdRatio,
        );
        emit({ type: 'usage', usage: turnResponse.usage, cost, context: contextAfter });

        const toolCalls = sanitizedParts.filter((p): p is ToolCallPart => p.type === 'tool_call');
        if (toolCalls.length === 0) {
          stopReason = 'completed';
          break;
        }

        const toolResults: ToolResultPart[] = [];

        for (const call of toolCalls) {
          if (controller.signal.aborted) {
            stopReason = 'cancelled';
            break;
          }

          const started = Date.now();
          const toolImpl = this.tools.get(call.name);
          if (!toolImpl) {
            const msg = `Unknown tool "${call.name}".`;
            toolResults.push({
              type: 'tool_result',
              toolCallId: call.id,
              toolName: call.name,
              content: msg,
              isError: true,
            });
            emit({
              type: 'tool_result',
              toolCallId: call.id,
              toolName: call.name,
              output: msg,
              isError: true,
              durationMs: Date.now() - started,
            });
            continue;
          }

          emit({
            type: 'tool_call_start',
            toolCallId: call.id,
            toolName: call.name,
            arguments: call.arguments,
            riskCategory: toolImpl.definition.riskCategory,
          });

          const auth = await this.permissions.authorize(
            toolImpl.definition,
            call.arguments,
            session.permissionMode,
            session.workspaceRoot,
            options.approvalHandler,
            (req) => emit({ type: 'tool_approval_required', request: req }),
          );

          if (!auth.authorized) {
            this.audit.record({
              sessionId: session.id,
              category: 'permission',
              action: `tool_denied:${call.name}`,
              outcome: 'denied',
              details: { mode: session.permissionMode, reason: auth.reason, args: call.arguments },
            });
            const deniedMsg = `Permission denied: ${auth.reason}`;
            toolResults.push({
              type: 'tool_result',
              toolCallId: call.id,
              toolName: call.name,
              content: deniedMsg,
              isError: true,
            });
            emit({
              type: 'tool_result',
              toolCallId: call.id,
              toolName: call.name,
              output: deniedMsg,
              isError: true,
              durationMs: Date.now() - started,
            });
            continue;
          }

          try {
            let rawOutput: string;
            if (call.name === 'spawn_subagent') {
              rawOutput = await this.executeSubagentTool(
                session,
                call.arguments,
                depth + 1,
                controller.signal,
                options.approvalHandler,
                emit,
              );
            } else {
              rawOutput = await toolImpl.execute(call.arguments, {
                workspaceRoot: session.workspaceRoot,
                haskaHome: this.store.haskaHome,
                sessionId: session.id,
                permissionMode: session.permissionMode,
                signal: controller.signal,
                onPlanUpdate: (items) => {
                  session.plan = items;
                  this.store.saveSession(session);
                  emit({ type: 'plan_updated', plan: items });
                },
              });
            }

            // Detect & redact any accidental secret exposure in tool outputs.
            const secretFindings = detectSecrets(rawOutput);
            let safeOutput = redactText(rawOutput);
            if (secretFindings.length > 0) {
              this.audit.record({
                sessionId: session.id,
                category: 'security',
                action: 'secret_redacted_in_tool_output',
                outcome: 'warning',
                details: { tool: call.name, findings: secretFindings },
              });
            }

            let injectionWarning: string | undefined;
            if (toolImpl.definition.untrustedOutput) {
              const analysis = sanitizeUntrustedContent(call.name, safeOutput);
              safeOutput = analysis.wrappedContent;
              if (analysis.suspicious) {
                injectionWarning = `Potential prompt injection detected in ${call.name}: ${analysis.matchedPatterns.join(', ')}`;
                this.audit.record({
                  sessionId: session.id,
                  category: 'security',
                  action: 'prompt_injection_detected',
                  outcome: 'warning',
                  details: { tool: call.name, patterns: analysis.matchedPatterns },
                });
              }
            }

            this.audit.record({
              sessionId: session.id,
              category: 'tool',
              action: `tool_executed:${call.name}`,
              outcome: 'allowed',
              details: { durationMs: Date.now() - started, args: call.arguments },
            });

            toolResults.push({
              type: 'tool_result',
              toolCallId: call.id,
              toolName: call.name,
              content: safeOutput,
              isError: false,
            });
            emit({
              type: 'tool_result',
              toolCallId: call.id,
              toolName: call.name,
              output: safeOutput,
              isError: false,
              durationMs: Date.now() - started,
              injectionWarning,
            });
          } catch (err) {
            const errMsg = redactText(err instanceof Error ? err.message : String(err));
            this.audit.record({
              sessionId: session.id,
              category: 'tool',
              action: `tool_error:${call.name}`,
              outcome: 'error',
              details: { error: errMsg, args: call.arguments },
            });
            toolResults.push({
              type: 'tool_result',
              toolCallId: call.id,
              toolName: call.name,
              content: `Tool error: ${errMsg}`,
              isError: true,
            });
            emit({
              type: 'tool_result',
              toolCallId: call.id,
              toolName: call.name,
              output: `Tool error: ${errMsg}`,
              isError: true,
              durationMs: Date.now() - started,
            });
          }
        }

        if (toolResults.length > 0) {
          session.messages.push({
            id: `msg_${crypto.randomBytes(5).toString('hex')}`,
            role: 'tool',
            parts: toolResults,
            createdAt: new Date().toISOString(),
          });
          this.store.saveSession(session);
        }

        if (step === maxSteps - 1) {
          stopReason = 'max_steps';
          emit({
            type: 'warning',
            code: 'max_steps_reached',
            message: `Reached maximum step limit (${maxSteps}) for "${session.performanceProfile}" profile.`,
          });
        }
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        stopReason = 'cancelled';
        emit({ type: 'cancelled', reason: 'Execution cancelled.' });
      } else {
        stopReason = 'error';
        const classified = classifyProviderError(err, effectiveProvider.name, apiKey ? [apiKey] : []);
        emit({
          type: 'error',
          code: classified.code,
          message: classified.message,
          retryable: classified.retryable,
          requiresKeyReplacement: classified.requiresKeyReplacement,
          actionHint: classified.actionHint,
        });
        this.audit.record({
          sessionId: session.id,
          category: 'provider',
          action: `turn_error:${classified.code}`,
          outcome: 'error',
          details: {
            providerId: effectiveProvider.id,
            modelId: session.modelId,
            code: classified.code,
            message: classified.message,
          },
        });
        throw classified;
      }
    } finally {
      options.signal?.removeEventListener('abort', onExternalAbort);
      if (depth === 0) {
        this.activeControllers.delete(session.id);
      }
      emit({
        type: 'turn_end',
        sessionId: session.id,
        turnId,
        stopReason,
        assistantMessage: lastAssistantMessage,
      });
    }

    return lastAssistantMessage;
  }

  private async executeSubagentTool(
    parentSession: SessionState,
    args: Record<string, unknown>,
    nextDepth: number,
    parentSignal: AbortSignal,
    approvalHandler: ApprovalHandler | undefined,
    parentEmit: (ev: AgentEvent) => void,
  ): Promise<string> {
    if (nextDepth > MAX_SUBAGENT_DEPTH) {
      throw new Error(`Maximum subagent nesting depth (${MAX_SUBAGENT_DEPTH}) exceeded.`);
    }
    const role = String(args.role ?? 'Worker Subagent');
    const prompt = String(args.prompt ?? '').trim();
    if (!prompt) throw new Error('Subagent prompt is required.');

    const childSession = this.createSession({
      workspaceRoot: parentSession.workspaceRoot,
      title: `Subagent: ${role}`,
      providerId: parentSession.providerId,
      modelId: parentSession.modelId,
      protocol: parentSession.protocol,
      reasoningEffort: parentSession.reasoningEffort,
      performanceProfile: parentSession.performanceProfile,
      permissionMode: parentSession.permissionMode,
      language: parentSession.language,
    });

    try {
      const result = await this.runTurn({
        sessionId: childSession.id,
        userMessage: prompt,
        depth: nextDepth,
        subagentRole: role,
        signal: parentSignal,
        approvalHandler,
        onEvent: (ev) => {
          parentEmit({
            type: 'subagent_event',
            subagentId: childSession.id,
            role,
            event: ev,
          });
        },
      });
      const text = result.parts
        .filter((p) => p.type === 'text')
        .map((p) => (p.type === 'text' ? p.text : ''))
        .join('\n')
        .trim();
      return text || '(Subagent completed without text summary.)';
    } finally {
      this.store.deleteSession(childSession.id);
    }
  }

  private registerCoreTools(): void {
    this.tools.registerMany(createFilesystemTools());
    this.tools.registerMany(createTerminalTools(this.backgroundTasks));
    this.tools.registerMany(createBrowserTools(this.browser));
    this.tools.registerMany(createDesktopTools());
    this.tools.registerMany(createPlanningTools());
    this.tools.register(createSkillTool());
    this.tools.register({
      definition: {
        name: 'spawn_subagent',
        description:
          'Delegate an isolated, focused subtask (research, code review, verification, file synthesis) to a child subagent with a fresh context window.',
        riskCategory: 'subagent',
        inputSchema: {
          type: 'object',
          properties: {
            role: { type: 'string', description: 'Short role title (e.g., "Code Reviewer", "Test Verifier").' },
            prompt: { type: 'string', description: 'Complete instructions and expected output for the subagent.' },
          },
          required: ['role', 'prompt'],
          additionalProperties: false,
        },
      },
      async execute() {
        throw new Error('spawn_subagent is handled directly by AgentEngine.');
      },
    });
  }
}
