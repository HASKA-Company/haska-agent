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
  ];
}
