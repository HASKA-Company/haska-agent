import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import {
  AgentEngine,
  ProviderClient,
  createProviderConfigFromTemplate,
  detectChromiumBinary,
  detectDesktopCapabilities,
  discoverSkills,
  listProviderTemplates,
  resolveHaskaHome,
  type Language,
  type PerformanceProfile,
  type PermissionMode,
  type ProtocolType,
  type ReasoningEffort,
} from '@haska-agent/core';
import { startHaskaServer } from '@haska-agent/server';
import { renderAgentEventToStdout, runInteractiveRepl } from './repl.js';

const VERSION = '0.2.0';

async function readSecretFromStdin(promptLabel?: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return Buffer.concat(chunks).toString('utf8').trim();
  }

  return await new Promise<string>((resolve) => {
    if (promptLabel) process.stdout.write(promptLabel);
    const stdin = process.stdin;
    const wasRaw = Boolean(stdin.isRaw);
    stdin.setRawMode?.(true);
    stdin.resume();
    let value = '';
    const onData = (buf: Buffer) => {
      const ch = buf.toString('utf8');
      if (ch === '\r' || ch === '\n') {
        stdin.setRawMode?.(wasRaw);
        stdin.pause();
        stdin.off('data', onData);
        process.stdout.write('\n');
        resolve(value.trim());
      } else if (ch === '\u0003') {
        stdin.setRawMode?.(wasRaw);
        stdin.pause();
        stdin.off('data', onData);
        process.stdout.write('\n');
        resolve('');
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        value += ch;
        process.stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });
}

function parseFlags(argv: string[]): { positionals: string[]; flags: Record<string, string | boolean> } {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === '-h') {
      flags.help = true;
    } else if (token === '-v') {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function printHelp(): void {
  process.stdout.write(
    [
      `HASKA Agent CLI v${VERSION}`,
      '',
      'Usage:',
      '  haska [chat] [options]                 Launch interactive terminal agent',
      '  haska run "<prompt>" [options]         Run a single autonomous task non-interactively',
      '  haska ui [--port 4317]                 Start local server and open HASKA Studio UI',
      '  haska serve [--port 4317]              Start authenticated local loopback daemon',
      '  haska provider list                    List providers and credential status',
      '  haska provider set <id> [options]      Configure provider (interactive hidden key prompt or --api-key-stdin)',
      '  haska provider test <id>               Test connection and discover models',
      '  haska session list                     List saved sessions',
      '  haska skills list                      List discovered SKILL.md skills',
      '  haska doctor                           Check environment, storage, vault, browser & desktop tools',
      '  haska uninstall --confirm              Remove HASKA Agent local state ($HASKA_HOME) safely',
      '',
      'Common options:',
      '  --workspace <path>                     Workspace directory (default: current directory)',
      '  --provider <id>                        Provider ID (miraiapi, mwapi, anthropic, openai, ollama, custom)',
      '  --protocol <name>                      openai-chat | openai-responses | anthropic-messages',
      '  --model <id>                           Model identifier',
      '  --effort <level>                       low | medium | high | max',
      '  --profile <name>                       fast | standard | deep',
      '  --mode <mode>                          read_only | plan | workspace | auto_approve | full_access',
      '  --lang <en|ar>                         Interface & response language',
      '  --session <id>                         Resume an existing session by ID',
      '  --thinking                             Print reasoning/thinking stream deltas',
      '  --json                                 Emit structured JSON events in `haska run`',
      '',
    ].join('\n'),
  );
}

function locateWebDistDir(): string | undefined {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../../apps/web/dist'),
    path.resolve(here, '../../web/dist'),
    path.resolve(process.cwd(), 'apps/web/dist'),
  ];
  return candidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
}

function openUrlInBrowser(url: string): void {
  const cmd =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {
    // User can open URL manually.
  }
}

export async function runCli(argv: string[]): Promise<number> {
  const { positionals, flags } = parseFlags(argv);

  if (flags.version) {
    process.stdout.write(`haska-agent ${VERSION}\n`);
    return 0;
  }
  if (flags.help) {
    printHelp();
    return 0;
  }

  const command = positionals[0] || 'chat';
  const workspaceRoot = path.resolve(typeof flags.workspace === 'string' ? flags.workspace : process.cwd());

  if (command === 'uninstall') {
    const home = resolveHaskaHome();
    if (!flags.confirm) {
      process.stdout.write(
        `This will delete HASKA Agent local state at: ${home}\nNo other tools (.claude, .codex, .openclaw) will be touched.\nRe-run with: haska uninstall --confirm\n`,
      );
      return 0;
    }
    if (fs.existsSync(home)) {
      fs.rmSync(home, { recursive: true, force: true });
      process.stdout.write(`Removed HASKA Agent data directory: ${home}\n`);
    } else {
      process.stdout.write(`HASKA Agent data directory already absent: ${home}\n`);
    }
    return 0;
  }

  const engine = new AgentEngine();
  await engine.init();

  try {
    if (command === 'doctor') {
      const cfg = engine.getConfig();
      const desktop = detectDesktopCapabilities();
      const browser = detectChromiumBinary();
      const info = {
        version: VERSION,
        nodeVersion: process.version,
        platform: `${process.platform}/${process.arch}`,
        haskaHome: engine.store.haskaHome,
        storageBackend: engine.store.getStorageBackend(),
        vaultBackend: engine.vault.getBackendKind(),
        activeProvider: cfg.activeProviderId,
        activeModel: cfg.activeModelId,
        configuredKeys: engine.vault.listConfiguredProviders(),
        browserBinary: browser,
        desktopCapabilities: desktop,
      };
      process.stdout.write(`${JSON.stringify(info, null, 2)}\n`);
      return 0;
    }

    if (command === 'provider') {
      const sub = positionals[1] || 'list';
      if (sub === 'list') {
        const cfg = engine.getConfig();
        for (const t of listProviderTemplates()) {
          const p = cfg.providers[t.id] ?? createProviderConfigFromTemplate(t.id);
          const activeMark = cfg.activeProviderId === p.id ? '*' : ' ';
          const keyState = !p.requiresApiKey ? 'local/no-key' : engine.vault.hasKey(p.id) ? 'key-set' : 'missing-key';
          process.stdout.write(
            `${activeMark} ${p.id.padEnd(11)} ${p.protocol.padEnd(20)} ${keyState.padEnd(13)} ${p.baseUrl}  (default: ${p.defaultModel || 'manual'})\n`,
          );
        }
        return 0;
      }

      if (sub === 'set') {
        const id = positionals[2];
        if (!id) {
          process.stderr.write('Usage: haska provider set <id> [--api-key-stdin] [--base-url <url>] [--protocol <proto>] [--model <model>] [--activate]\n');
          return 1;
        }
        const cfg = engine.getConfig();
        const base = cfg.providers[id] ?? createProviderConfigFromTemplate(id);
        const protocol = (typeof flags.protocol === 'string' ? flags.protocol : base.protocol) as ProtocolType;
        const templated = createProviderConfigFromTemplate(base.templateId, {
          ...base,
          protocol,
          baseUrl: typeof flags['base-url'] === 'string' ? flags['base-url'] : undefined,
          defaultModel: typeof flags.model === 'string' ? flags.model : base.defaultModel,
          name: typeof flags.name === 'string' ? flags.name : base.name,
        });
        if (typeof flags['base-url'] !== 'string' && typeof flags.protocol === 'string') {
          // Allow protocolBaseUrls from template to apply when switching protocol without explicit base-url.
          templated.baseUrl = createProviderConfigFromTemplate(base.templateId, { protocol }).baseUrl;
        }

        let apiKey: string | undefined;
        if (flags['api-key-stdin']) {
          apiKey = await readSecretFromStdin();
        } else if (typeof process.env.HASKA_API_KEY === 'string' && process.env.HASKA_API_KEY.trim()) {
          apiKey = process.env.HASKA_API_KEY.trim();
        } else if (typeof flags['api-key'] === 'string') {
          process.stderr.write(
            'Security note: avoid passing --api-key in command-line arguments (visible in shell history/process list). Prefer interactive prompt, --api-key-stdin, or HASKA_API_KEY.\n',
          );
          apiKey = flags['api-key'];
        } else if (templated.requiresApiKey && process.stdin.isTTY && !flags['no-key-prompt']) {
          const entered = await readSecretFromStdin(`Enter API key for "${templated.name}" (hidden, press Enter to keep current): `);
          if (entered) apiKey = entered;
        }

        engine.setProviderConfig(templated, apiKey);
        if (flags.activate) {
          engine.updateConfig({
            activeProviderId: templated.id,
            activeModelId: templated.defaultModel || cfg.activeModelId,
          });
        }
        process.stdout.write(
          `Saved provider "${templated.id}" (${templated.protocol} @ ${templated.baseUrl}, vault: ${engine.vault.getBackendKind()}).\n`,
        );
        return 0;
      }

      if (sub === 'test') {
        const id = positionals[2] || engine.getConfig().activeProviderId;
        const cfg = engine.getConfig();
        const provider = cfg.providers[id];
        if (!provider) {
          process.stderr.write(`Unknown provider: ${id}\n`);
          return 1;
        }
        const apiKey = engine.vault.getKey(id);
        const client = new ProviderClient({ networkPolicy: cfg.networkPolicy });
        const result = await client.testConnection(provider, apiKey);
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        return result.ok ? 0 : 1;
      }

      process.stderr.write(`Unknown provider subcommand: ${sub}\n`);
      return 1;
    }

    if (command === 'session') {
      const sub = positionals[1] || 'list';
      if (sub === 'list') {
        const list = engine.store.listSessions(50);
        if (list.length === 0) {
          process.stdout.write('No saved sessions.\n');
          return 0;
        }
        for (const s of list) {
          process.stdout.write(`${s.id}  ${s.updatedAt}  [${s.providerId}/${s.modelId}]  (${s.messageCount} msgs)  ${s.title}\n`);
        }
        return 0;
      }
      if (sub === 'delete' && positionals[2]) {
        const ok = engine.store.deleteSession(positionals[2]);
        process.stdout.write(ok ? `Deleted session ${positionals[2]}\n` : `Session not found.\n`);
        return ok ? 0 : 1;
      }
      return 0;
    }

    if (command === 'skills') {
      const skills = discoverSkills(workspaceRoot, engine.store.haskaHome);
      if (skills.length === 0) {
        process.stdout.write('No SKILL.md skills found in workspace or user skills directory.\n');
      } else {
        for (const s of skills) {
          process.stdout.write(`- ${s.name} [${s.source}] ${s.description}\n  ${s.filePath}\n`);
        }
      }
      return 0;
    }

    if (command === 'serve' || command === 'ui') {
      const port = typeof flags.port === 'string' ? Number(flags.port) : 4317;
      const webDistDir = locateWebDistDir();
      const running = await startHaskaServer({
        engine,
        host: '127.0.0.1',
        port: Number.isFinite(port) ? port : 4317,
        webDistDir,
      });

      process.stdout.write(`HASKA Agent Daemon listening on ${running.url}\n`);
      if (command === 'serve') {
        process.stdout.write(`Auth Bearer Token (local session): ${running.token}\n`);
      }
      if (command === 'ui') {
        if (!webDistDir) {
          process.stdout.write('Note: Web UI bundle not built yet. Run `pnpm --filter @haska-agent/web build`.\n');
        } else {
          process.stdout.write(`Opening HASKA Studio at ${running.url}\n`);
          openUrlInBrowser(running.url);
        }
      }

      await new Promise<void>((resolve) => {
        const stop = async () => {
          await running.close();
          resolve();
        };
        process.once('SIGINT', () => void stop());
        process.once('SIGTERM', () => void stop());
      });
      return 0;
    }

    if (command === 'run') {
      const prompt = positionals.slice(1).join(' ').trim();
      if (!prompt) {
        process.stderr.write('Usage: haska run "<prompt>" [--mode auto_approve] [--provider ...] [--model ...]\n');
        return 1;
      }

      const session =
        typeof flags.session === 'string' && engine.store.loadSession(flags.session)
          ? engine.store.loadSession(flags.session)!
          : engine.createSession({
              workspaceRoot,
              providerId: typeof flags.provider === 'string' ? flags.provider : undefined,
              modelId: typeof flags.model === 'string' ? flags.model : undefined,
              protocol: typeof flags.protocol === 'string' ? (flags.protocol as ProtocolType) : undefined,
              reasoningEffort: typeof flags.effort === 'string' ? (flags.effort as ReasoningEffort) : undefined,
              performanceProfile:
                typeof flags.profile === 'string' ? (flags.profile as PerformanceProfile) : undefined,
              permissionMode: typeof flags.mode === 'string' ? (flags.mode as PermissionMode) : undefined,
              language: typeof flags.lang === 'string' ? (flags.lang as Language) : undefined,
            });

      const jsonMode = Boolean(flags.json);
      await engine.runTurn({
        sessionId: session.id,
        userMessage: prompt,
        onEvent: (ev) => {
          if (jsonMode) {
            process.stdout.write(`${JSON.stringify(ev)}\n`);
          } else {
            renderAgentEventToStdout(ev, Boolean(flags.thinking));
          }
        },
        approvalHandler: async (req) => {
          // Non-interactive `haska run` never auto-approves destructive operations!
          if (req.isDestructive) return 'deny';
          if (session.permissionMode === 'auto_approve' || session.permissionMode === 'full_access') {
            return 'allow_once';
          }
          return 'deny';
        },
      });
      return 0;
    }

    // Default: interactive chat REPL
    const session =
      typeof flags.session === 'string' && engine.store.loadSession(flags.session)
        ? engine.store.loadSession(flags.session)!
        : engine.createSession({
            workspaceRoot,
            providerId: typeof flags.provider === 'string' ? flags.provider : undefined,
            modelId: typeof flags.model === 'string' ? flags.model : undefined,
            protocol: typeof flags.protocol === 'string' ? (flags.protocol as ProtocolType) : undefined,
            reasoningEffort: typeof flags.effort === 'string' ? (flags.effort as ReasoningEffort) : undefined,
            performanceProfile:
              typeof flags.profile === 'string' ? (flags.profile as PerformanceProfile) : undefined,
            permissionMode: typeof flags.mode === 'string' ? (flags.mode as PermissionMode) : undefined,
            language: typeof flags.lang === 'string' ? (flags.lang as Language) : undefined,
          });

    await runInteractiveRepl(engine, session, { showThinking: Boolean(flags.thinking) });
    return 0;
  } finally {
    await engine.shutdown();
  }
}
