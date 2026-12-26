#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import {
  AgentEngine,
  PermissionEngine,
  classifyCommand,
  compactSessionMessages,
  parseSseStream,
  redactText,
} from '../packages/core/dist/index.js';

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-bench-'));
const tmpWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'haska-bench-ws-'));

try {
  const results = {};

  // 1. Engine cold start + SQLite init
  const t0 = performance.now();
  const engine = new AgentEngine({ haskaHome: tmpHome, vaultBackend: 'file' });
  await engine.init();
  results.engineInitMs = Number((performance.now() - t0).toFixed(2));
  results.storageBackend = engine.store.getStorageBackend();

  // 2. Encrypted Vault write/read latency (50 ops)
  const tVaultStart = performance.now();
  for (let i = 0; i < 20; i++) {
    engine.vault.setKey(`bench_${i}`, `sk-bench-key-${i}-1234567890abcdef`);
    engine.vault.getKey(`bench_${i}`);
  }
  results.vaultAvgSetGetMs = Number(((performance.now() - tVaultStart) / 20).toFixed(2));

  // 3. Permission & Command Policy evaluation (5,000 ops)
  const perm = new PermissionEngine();
  const shellTool = engine.tools.get('run_command').definition;
  const tPermStart = performance.now();
  for (let i = 0; i < 5000; i++) {
    perm.evaluate(shellTool, { command: i % 2 === 0 ? 'git status' : 'npm test' }, 'workspace', tmpWorkspace);
    classifyCommand('sudo rm -rf /');
  }
  results.policyEvalPerSec = Math.round(10000 / ((performance.now() - tPermStart) / 1000));

  // 4. Secret redaction throughput (2,000 strings)
  const syntheticPrefix = 'sk-' + 'ant-' + 'api03-';
  const sample = `Authorization: Bearer ${syntheticPrefix}benchredactionpayload1234567890 failed on host`;
  const tRedStart = performance.now();
  for (let i = 0; i < 2000; i++) {
    redactText(sample);
  }
  results.redactionOpsPerSec = Math.round(2000 / ((performance.now() - tRedStart) / 1000));

  // 5. SSE stream parsing (2,000 events)
  const chunks = [];
  for (let i = 0; i < 2000; i++) {
    chunks.push(`event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"text":"tok_${i}"}}\n\n`);
  }
  const encoded = new TextEncoder().encode(chunks.join(''));
  const stream = new ReadableStream({
    start(ctrl) {
      for (let off = 0; off < encoded.length; off += 1024) {
        ctrl.enqueue(encoded.subarray(off, off + 1024));
      }
      ctrl.close();
    },
  });
  const tSseStart = performance.now();
  let sseCount = 0;
  for await (const _ev of parseSseStream(stream)) {
    sseCount++;
  }
  results.sseEventsPerSec = Math.round(sseCount / ((performance.now() - tSseStart) / 1000));

  // 6. Session SQLite save/load + Compaction (100 messages)
  const session = engine.createSession({ workspaceRoot: tmpWorkspace });
  for (let i = 0; i < 100; i++) {
    session.messages.push({
      id: `m_${i}`,
      role: i % 2 === 0 ? 'user' : 'assistant',
      parts: [{ type: 'text', text: `Benchmark message ${i} `.repeat(20) }],
      createdAt: new Date().toISOString(),
    });
  }
  const tSaveStart = performance.now();
  engine.store.saveSession(session);
  engine.store.loadSession(session.id);
  results.sessionSaveLoad100MsgsMs = Number((performance.now() - tSaveStart).toFixed(2));

  const tCompactStart = performance.now();
  compactSessionMessages(session, 6);
  results.compact100MsgsMs = Number((performance.now() - tCompactStart).toFixed(2));

  const mem = process.memoryUsage();
  results.rssMb = Number((mem.rss / 1024 / 1024).toFixed(2));
  results.heapUsedMb = Number((mem.heapUsed / 1024 / 1024).toFixed(2));

  await engine.shutdown();
  console.log(JSON.stringify(results, null, 2));
} finally {
  fs.rmSync(tmpHome, { recursive: true, force: true });
  fs.rmSync(tmpWorkspace, { recursive: true, force: true });
}
