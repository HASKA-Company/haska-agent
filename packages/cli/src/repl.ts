import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  AgentEngine,
  ProviderClient,
  createProviderConfigFromTemplate,
  discoverSkills,
  listProviderTemplates,
  resolveModelCapabilities,
  type AgentEvent,
  type ApprovalDecision,
  type Language,
  type PerformanceProfile,
  type PermissionMode,
  type ProtocolType,
  type ReasoningEffort,
  type SessionState,
} from '@haska-agent/core';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
};

function formatBanner(session: SessionState): string {
  return [
    `${ANSI.bold}${ANSI.cyan}HASKA Agent${ANSI.reset} ${ANSI.dim}v0.2.0 — Your Models. Your Tools. Your Control.${ANSI.reset}`,
    `${ANSI.dim}Workspace:${ANSI.reset} ${session.workspaceRoot}`,
    `${ANSI.dim}Provider:${ANSI.reset} ${session.providerId} (${session.protocol})  ${ANSI.dim}Model:${ANSI.reset} ${session.modelId}`,
    `${ANSI.dim}Effort:${ANSI.reset} ${session.reasoningEffort}  ${ANSI.dim}Profile:${ANSI.reset} ${session.performanceProfile}  ${ANSI.dim}Mode:${ANSI.reset} ${session.permissionMode}`,
    `${ANSI.dim}Commands: /help /provider /model /effort /profile /mode /compact /session /usage /lang /clear /exit${ANSI.reset}`,
    '',
  ].join('\n');
}

export function renderAgentEventToStdout(ev: AgentEvent, showThinking = false): void {
  if (ev.type === 'text_delta') {
    process.stdout.write(ev.text);
  } else if (ev.type === 'thinking_delta' && showThinking) {
    process.stdout.write(`${ANSI.gray}${ev.text}${ANSI.reset}`);
  } else if (ev.type === 'tool_call_start') {
    process.stdout.write(
      `\n${ANSI.cyan}[tool:${ev.toolName}]${ANSI.reset} ${ANSI.dim}${JSON.stringify(ev.arguments).slice(0, 180)}${ANSI.reset}\n`,
    );
  } else if (ev.type === 'tool_result') {
    const status = ev.isError ? `${ANSI.red}ERR${ANSI.reset}` : `${ANSI.green}OK${ANSI.reset}`;
    const preview = ev.output.replace(/\s+/g, ' ').slice(0, 160);
    process.stdout.write(`${ANSI.dim}  -> ${status} (${ev.durationMs}ms): ${preview}${ANSI.reset}\n`);
    if (ev.injectionWarning) {
      process.stdout.write(`${ANSI.yellow}  ! ${ev.injectionWarning}${ANSI.reset}\n`);
    }
  } else if (ev.type === 'plan_updated') {
    process.stdout.write(`\n${ANSI.bold}Plan Updated:${ANSI.reset}\n`);
    for (const step of ev.plan) {
      const icon = step.status === 'done' ? '[x]' : step.status === 'in_progress' ? '[~]' : '[ ]';
      process.stdout.write(`  ${icon} ${step.title}\n`);
    }
  } else if (ev.type === 'compaction') {
    process.stdout.write(
      `\n${ANSI.yellow}[compacted context: ${ev.beforeMessages} -> ${ev.afterMessages} messages]${ANSI.reset}\n`,
    );
  } else if (ev.type === 'warning') {
    process.stdout.write(`\n${ANSI.yellow}[warning] ${ev.message}${ANSI.reset}\n`);
  } else if (ev.type === 'error') {
    process.stdout.write(`\n${ANSI.red}[error:${ev.code}] ${ev.message}${ANSI.reset}\n`);
    if (ev.actionHint) {
      process.stdout.write(`${ANSI.yellow}  hint: ${ev.actionHint}${ANSI.reset}\n`);
    }
  } else if (ev.type === 'cancelled') {
    process.stdout.write(`\n${ANSI.yellow}[cancelled] ${ev.reason}${ANSI.reset}\n`);
  } else if (ev.type === 'turn_end') {
    process.stdout.write('\n');
  }
}

export async function runInteractiveRepl(
  engine: AgentEngine,
  initialSession: SessionState,
  options?: { showThinking?: boolean },
): Promise<void> {
  let session = initialSession;
  const rl = readline.createInterface({ input, output });
  let running = false;

  const onSigInt = () => {
    if (running) {
      engine.cancelSession(session.id);
    } else {
      rl.close();
    }
  };
  process.on('SIGINT', onSigInt);

  process.stdout.write(formatBanner(session));

  try {
    while (true) {
      let line: string;
      try {
        line = await rl.question(`${ANSI.cyan}haska>${ANSI.reset} `);
      } catch {
        break;
      }

      const trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed === '/exit' || trimmed === '/quit') break;

      if (trimmed === '/help') {
        process.stdout.write(
          [
            'Slash commands:',
            '  /provider <id> [protocol]  Switch provider (miraiapi, mwapi, anthropic, openai, ollama, custom)',
            '  /key <providerId>          Set or replace API key securely in vault',
            '  /model <modelId>           Switch model mid-session',
            '  /effort <low|medium|high|max>  Set reasoning effort',
            '  /profile <fast|standard|deep>  Set performance profile',
            '  /mode <read_only|plan|workspace|auto_approve|full_access>  Set permission mode',
            '  /lang <en|ar>              Switch response language',
            '  /compact                   Compact conversation context now',
            '  /usage                     Show token usage and estimated cost',
            '  /skills                    List discovered SKILL.md skills',
            '  /sessions                  List recent sessions',
            '  /stop                      Emergency stop (halt tasks & revert to Workspace mode)',
            '  /clear                     Start a fresh session',
            '  /exit                      Quit HASKA Agent',
            '',
          ].join('\n'),
        );
        continue;
      }

      if (trimmed.startsWith('/mode ')) {
        const nextMode = trimmed.slice(6).trim() as PermissionMode;
        const valid: PermissionMode[] = ['read_only', 'plan', 'workspace', 'auto_approve', 'full_access'];
        if (!valid.includes(nextMode)) {
          process.stdout.write(`${ANSI.red}Invalid mode. Choose: ${valid.join(', ')}${ANSI.reset}\n`);
          continue;
        }
        session = engine.updateSessionSettings(session.id, { permissionMode: nextMode });
        process.stdout.write(`${ANSI.green}Permission mode -> ${nextMode}${ANSI.reset}\n`);
        continue;
      }

      if (trimmed.startsWith('/effort ')) {
        const next = trimmed.slice(8).trim() as ReasoningEffort;
        if (!['low', 'medium', 'high', 'max'].includes(next)) {
          process.stdout.write(`${ANSI.red}Invalid effort. Choose: low, medium, high, max${ANSI.reset}\n`);
          continue;
        }
        session = engine.updateSessionSettings(session.id, { reasoningEffort: next });
        const caps = resolveModelCapabilities(session.providerId, session.protocol, session.modelId);
        process.stdout.write(
          `${ANSI.green}Reasoning effort -> ${next}${ANSI.reset} ${ANSI.dim}(supported for ${session.modelId}: ${caps.supportedEfforts.join(', ') || 'none'})${ANSI.reset}\n`,
        );
        continue;
      }

      if (trimmed.startsWith('/profile ')) {
        const next = trimmed.slice(9).trim() as PerformanceProfile;
        if (!['fast', 'standard', 'deep'].includes(next)) {
          process.stdout.write(`${ANSI.red}Invalid profile. Choose: fast, standard, deep${ANSI.reset}\n`);
          continue;
        }
        session = engine.updateSessionSettings(session.id, { performanceProfile: next });
        process.stdout.write(`${ANSI.green}Performance profile -> ${next}${ANSI.reset}\n`);
        continue;
      }

      if (trimmed.startsWith('/model ')) {
        const modelId = trimmed.slice(7).trim();
        session = engine.updateSessionSettings(session.id, { modelId });
        process.stdout.write(`${ANSI.green}Switched model -> ${modelId}${ANSI.reset}\n`);
        continue;
      }

      if (trimmed.startsWith('/provider ')) {
        const parts = trimmed.slice(10).trim().split(/\s+/);
        const providerId = parts[0] || '';
        const protocol = parts[1] as ProtocolType | undefined;
        try {
          session = engine.updateSessionSettings(session.id, { providerId, protocol });
          process.stdout.write(
            `${ANSI.green}Switched provider -> ${session.providerId} (${session.protocol}, model: ${session.modelId})${ANSI.reset}\n`,
          );
        } catch (err) {
          process.stdout.write(`${ANSI.red}${err instanceof Error ? err.message : String(err)}${ANSI.reset}\n`);
        }
        continue;
      }

      if (trimmed.startsWith('/key ')) {
        const providerId = trimmed.slice(5).trim();
        const keyInput = await rl.question(`Enter API key for "${providerId}": `);
        if (!keyInput.trim()) {
          process.stdout.write(`${ANSI.yellow}Cancelled.${ANSI.reset}\n`);
          continue;
        }
        const cfg = engine.getConfig();
        const provider = cfg.providers[providerId] ?? createProviderConfigFromTemplate(providerId);
        engine.setProviderConfig(provider, keyInput.trim());
        const client = new ProviderClient({ networkPolicy: cfg.networkPolicy });
        const test = await client.testConnection(provider, keyInput.trim());
        process.stdout.write(
          `${test.ok ? ANSI.green : ANSI.yellow}Key stored (${engine.vault.getBackendKind()}). Test: ${test.message}${ANSI.reset}\n`,
        );
        continue;
      }

      if (trimmed.startsWith('/lang ')) {
        const lang = trimmed.slice(6).trim() as Language;
        if (lang !== 'en' && lang !== 'ar') {
          process.stdout.write(`${ANSI.red}Choose en or ar.${ANSI.reset}\n`);
          continue;
        }
        session = engine.updateSessionSettings(session.id, { language: lang });
        process.stdout.write(`${ANSI.green}Language -> ${lang}${ANSI.reset}\n`);
        continue;
      }

      if (trimmed === '/compact') {
        const res = engine.compactSession(session.id);
        process.stdout.write(
          res.compacted
            ? `${ANSI.green}Compacted ${res.beforeMessages} -> ${res.afterMessages} messages.${ANSI.reset}\n`
            : `${ANSI.dim}Session does not need compaction yet (${res.beforeMessages} messages).${ANSI.reset}\n`,
        );
        continue;
      }

      if (trimmed === '/usage') {
        const fresh = engine.store.loadSession(session.id) ?? session;
        process.stdout.write(
          `Turns: ${fresh.usage.turnCount} | Input: ${fresh.usage.inputTokens} | Output: ${fresh.usage.outputTokens} | Reasoning: ${fresh.usage.reasoningTokens} | Est. Cost: $${fresh.usage.estimatedCostUsd.toFixed(6)}${fresh.usage.hasUnknownCostTurns ? ' (+ unknown turns)' : ''}\n`,
        );
        continue;
      }

      if (trimmed === '/skills') {
        const skills = discoverSkills(session.workspaceRoot, engine.store.haskaHome);
        if (skills.length === 0) process.stdout.write(`${ANSI.dim}No skills found.${ANSI.reset}\n`);
        else skills.forEach((s) => process.stdout.write(`- ${s.name} (${s.source}): ${s.description}\n`));
        continue;
      }

      if (trimmed === '/sessions') {
        const sessions = engine.store.listSessions(15);
        for (const s of sessions) {
          process.stdout.write(`${s.id}  ${s.updatedAt.slice(0, 19)}  [${s.providerId}/${s.modelId}]  ${s.title}\n`);
        }
        continue;
      }

      if (trimmed === '/stop') {
        const res = await engine.emergencyStop({ sessionId: session.id, revertToSafeMode: true });
        session = engine.store.loadSession(session.id) ?? session;
        process.stdout.write(
          `${ANSI.yellow}Emergency Stop complete (aborted: ${res.abortedSessions}, stopped bg tasks: ${res.stoppedBackgroundTasks}, mode -> workspace).${ANSI.reset}\n`,
        );
        continue;
      }

      if (trimmed === '/clear') {
        session = engine.createSession({ workspaceRoot: session.workspaceRoot });
        process.stdout.write(formatBanner(session));
        continue;
      }

      if (trimmed === '/providers') {
        for (const t of listProviderTemplates()) {
          const hasKey = engine.vault.hasKey(t.id);
          process.stdout.write(`- ${t.id} (${t.name}): ${t.defaultProtocol} ${hasKey ? '[key set]' : '[no key]'}\n`);
        }
        continue;
      }

      running = true;
      try {
        await engine.runTurn({
          sessionId: session.id,
          userMessage: trimmed,
          onEvent: (ev) => renderAgentEventToStdout(ev, options?.showThinking),
          approvalHandler: async (req): Promise<ApprovalDecision> => {
            process.stdout.write(
              `\n${ANSI.yellow}Approval Required:${ANSI.reset} ${req.toolName} (${req.riskCategory})\n  Reason: ${req.reason}\n  Args: ${JSON.stringify(req.arguments).slice(0, 260)}\n`,
            );
            const ans = (
              await rl.question(
                req.isDestructive
                  ? 'Allow this DESTRUCTIVE action? [y]es once / [n]o: '
                  : 'Allow action? [y]es once / [s]ession / [n]o: ',
              )
            )
              .trim()
              .toLowerCase();
            if (ans === 's' && !req.isDestructive) return 'allow_session';
            if (ans === 'y' || ans === 'yes') return 'allow_once';
            return 'deny';
          },
        });
        session = engine.store.loadSession(session.id) ?? session;
      } catch (err) {
        process.stdout.write(`${ANSI.red}Error: ${err instanceof Error ? err.message : String(err)}${ANSI.reset}\n`);
      } finally {
        running = false;
      }
    }
  } finally {
    process.off('SIGINT', onSigInt);
    rl.close();
  }
}
