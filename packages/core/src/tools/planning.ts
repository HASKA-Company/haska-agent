import type { PlanItem } from '../types/index.js';
import type { RegisteredTool } from './filesystem.js';

export function createPlanningTools(): RegisteredTool[] {
  return [
    {
      definition: {
        name: 'update_plan',
        description:
          'Create or update the structured multi-step execution plan shown to the user. Use this to break complex tasks into verifiable steps and track progress.',
        riskCategory: 'plan',
        inputSchema: {
          type: 'object',
          properties: {
            steps: {
              type: 'array',
              description: 'Ordered checklist of execution steps.',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  status: { type: 'string', enum: ['pending', 'in_progress', 'done', 'failed'] },
                  notes: { type: 'string' },
                },
                required: ['id', 'title', 'status'],
              },
            },
          },
          required: ['steps'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const rawSteps = Array.isArray(args.steps) ? (args.steps as PlanItem[]) : [];
        const normalized: PlanItem[] = rawSteps.map((s, idx) => ({
          id: String(s.id || `step-${idx + 1}`),
          title: String(s.title || `Step ${idx + 1}`),
          status:
            s.status === 'pending' || s.status === 'in_progress' || s.status === 'done' || s.status === 'failed'
              ? s.status
              : 'pending',
          notes: typeof s.notes === 'string' ? s.notes : undefined,
        }));
        ctx.onPlanUpdate?.(normalized);
        return `Plan updated (${normalized.length} steps: ${normalized.filter((s) => s.status === 'done').length} done).`;
      },
    },

    {
      definition: {
        name: 'verify_task',
        description:
          'Record a structured verification checklist before completing a task (checks run, evidence observed, and pass/fail status).',
        riskCategory: 'plan',
        inputSchema: {
          type: 'object',
          properties: {
            checks: {
              type: 'array',
              description: 'List of concrete verification checks performed.',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  passed: { type: 'boolean' },
                  evidence: { type: 'string' },
                },
                required: ['name', 'passed'],
              },
            },
            summary: { type: 'string', description: 'Concise overall verification summary.' },
          },
          required: ['checks'],
          additionalProperties: false,
        },
      },
      async execute(args) {
        const checks = Array.isArray(args.checks)
          ? (args.checks as Array<{ name: string; passed: boolean; evidence?: string }>)
          : [];
        const passed = checks.filter((c) => c.passed).length;
        const failed = checks.length - passed;
        const lines = [
          `Verification recorded: ${passed}/${checks.length} checks passed${failed > 0 ? ` (${failed} failed)` : ''}.`,
          ...checks.map((c) => `- [${c.passed ? 'PASS' : 'FAIL'}] ${c.name}${c.evidence ? ` — ${c.evidence}` : ''}`),
        ];
        if (typeof args.summary === 'string' && args.summary.trim()) {
          lines.push(`Summary: ${args.summary.trim()}`);
        }
        return lines.join('\n');
      },
    },
  ];
}
