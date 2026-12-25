import { db } from '@/lib/db';
import { openOutbox } from '@/lib/email/outbound';
import { sendingStopped } from '@/lib/deliverability/sending-stop';
import { contactIntake } from '@/lib/contacts/intake';
import { buildSegmentWhereClause } from '@/lib/segments/resolver';
import { nextStepNumber } from '@/lib/workflows/graph';
import { durationMs } from '@/lib/scheduling/delay';
import { validateOutgoingUrl } from '@/lib/http/ssrf';

export interface WorkflowStepConfig {
  // SEND_EMAIL
  templateId?: string;
  emailSubject?: string;
  emailBody?: string;
  toEmail?: string;
  fromName?: string;
  // HTTP_REQUEST / TRIGGER_WEBHOOK
  method?: 'GET' | 'POST' | 'PUT';
  url?: string;
  webhookUrl?: string;
  webhookMethod?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  // ASSIGN_TAG / ADD_TAG / REMOVE_TAG
  tagName?: string;
  tagId?: string;
  listName?: string;
  subscriptionStatus?: string;
  // DELAY
  amount?: number;
  unit?: 'minutes' | 'hours' | 'days' | 'weeks';
  untilTimestamp?: string;
  // LIST_STATUS
  listId?: string;
  // AB_SPLIT
  splitPercent?: number;
  // FILTER
  filterField?: string;
  filterOperator?: string;
  filterValue?: string;
}

export interface StepExecutionContext {
  runId: string;
  workflowId: string;
  stepNumber: number;
  contactId?: string | null;
  triggerPayload: Record<string, any>;
  currentPayload: Record<string, any>;
  stepConfig: WorkflowStepConfig;
}

export interface StepExecutionResult {
  success: boolean;
  output?: Record<string, any>;
  error?: string;
  isDelayed?: boolean;
  resumeAt?: Date;
  /** Which outgoing branch to follow (filter yes/no, A/B, list status). Omitted = default branch. */
  branch?: string;
}

// Guards against canvas cycles (e.g. a filter looping back on itself) without a delay in between.
const MAX_STEPS_PER_INVOCATION = 100;
// A run held at an email step while sending is stopped is looked at again after this long.
const STOPPED_RECHECK_MS = 10 * 60 * 1000;

export async function triggerWorkflow(
  workflowId: string,
  payload: Record<string, any>,
  contactId?: string | null
): Promise<string> {
  const workflow = await db.workflow.findUnique({
    where: { id: workflowId },
  });

  if (!workflow) {
    throw new Error('Workflow not found');
  }

  const run = await db.workflowRun.create({
    data: {
      workflowId: workflow.id,
      contactId: contactId || null,
      status: 'PENDING',
      currentStepNumber: 1,
      triggerPayload: payload,
      currentPayload: payload,
    },
  });

  // Run in background
  executeWorkflowRun(run.id, 1).catch((err) => {
    console.error(`Workflow execution error [run: ${run.id}]:`, err);
  });

  return run.id;
}

/**
 * Picks up runs whose delay has elapsed. Each run is claimed with a conditional update,
 * so overlapping scheduler ticks can't resume the same run twice.
 * Runs of workflows that aren't ACTIVE stay paused until the workflow is re-activated.
 */
export async function resumeDueWorkflowRuns(now: Date = new Date(), limit = 50) {
  const due = await db.workflowRun.findMany({
    where: { status: 'PAUSED_DELAY', resumeAt: { lte: now }, workflow: { status: 'ACTIVE' } },
    select: { id: true, currentStepNumber: true },
    orderBy: { resumeAt: 'asc' },
    take: limit,
  });

  let resumed = 0;
  for (const run of due) {
    const claimed = await db.workflowRun.updateMany({
      where: { id: run.id, status: 'PAUSED_DELAY' },
      data: { status: 'RUNNING', resumeAt: null },
    });
    if (claimed.count === 0) continue;

    resumed++;
    try {
      await executeWorkflowRun(run.id, run.currentStepNumber);
    } catch (err: any) {
      console.error(`Workflow resume error [run: ${run.id}]:`, err);
      await db.workflowRun.update({
        where: { id: run.id },
        data: { status: 'FAILED', completedAt: new Date(), error: err?.message || 'Resume failed' },
      });
    }
  }

  return { due: due.length, resumed };
}

export async function executeWorkflowRun(runId: string, fromStepNumber = 1): Promise<void> {
  const run = await db.workflowRun.findUnique({
    where: { id: runId },
    include: {
      workflow: {
        include: {
          steps: {
            orderBy: { stepNumber: 'asc' },
          },
        },
      },
      contact: true,
    },
  });

  if (!run || !run.workflow) {
    console.error(`WorkflowRun ${runId} not found`);
    return;
  }

  await db.workflowRun.update({
    where: { id: runId },
    data: { status: 'RUNNING', error: null },
  });

  let currentPayload = (run.currentPayload as Record<string, any>) || (run.triggerPayload as Record<string, any>) || {};
  const stepsByNumber = new Map(run.workflow.steps.map((s) => [s.stepNumber, s]));
  const lastStepNumber = Math.max(0, ...run.workflow.steps.map((s) => s.stepNumber));

  let step = stepsByNumber.get(fromStepNumber);
  let executed = 0;
  while (step) {
    if (++executed > MAX_STEPS_PER_INVOCATION) {
      await db.workflowRun.update({
        where: { id: run.id },
        data: { status: 'FAILED', completedAt: new Date(), error: 'Step limit exceeded (does the automation loop?)' },
      });
      return;
    }
    const startTime = Date.now();
    const config = (step.config as unknown as WorkflowStepConfig) || {};

    const ctx: StepExecutionContext = {
      runId: run.id,
      workflowId: run.workflowId,
      stepNumber: step.stepNumber,
      contactId: run.contactId,
      triggerPayload: (run.triggerPayload as Record<string, any>) || {},
      currentPayload,
      stepConfig: config,
    };

    let result: StepExecutionResult;

    if (step.stepType === 'TRIGGER') {
      result = { success: true, output: ctx.triggerPayload };
    } else if (step.stepType === 'DELAY') {
      result = executeDelay(ctx);
    } else {
      switch (step.actionType) {
        case 'SEND_EMAIL':
          if ((await sendingStopped()).stopped) {
            // Hold the run at this step, due again later, so it carries on after the stop is lifted.
            await db.workflowRun.update({
              where: { id: run.id },
              data: {
                status: 'PAUSED_DELAY',
                currentStepNumber: step.stepNumber,
                currentPayload,
                resumeAt: new Date(Date.now() + STOPPED_RECHECK_MS),
              },
            });
            return;
          }
          result = await executeSendEmail(ctx, run.contact);
          break;
        case 'ASSIGN_TAG':
        case 'ADD_TAG':
          result = await executeAssignTag(ctx, run.contact);
          break;
        case 'REMOVE_TAG':
          result = await executeRemoveTag(ctx, run.contact);
          break;
        case 'HTTP_REQUEST':
        case 'TRIGGER_WEBHOOK':
          result = await executeHttpRequest(ctx);
          break;
        case 'CONDITIONAL_FILTER':
          result = executeConditionalFilter(ctx, run.contact);
          break;
        case 'AB_SPLIT':
          result = executeAbSplit(ctx);
          break;
        case 'LIST_STATUS':
          result = await executeListStatus(ctx, run.contact);
          break;
        default:
          result = { success: false, error: `Unsupported action type: ${step.actionType}` };
      }
    }

    const durationMs = Date.now() - startTime;
    const following = nextStepNumber(step, result.branch, lastStepNumber);

    // Handle Delay checkpoint
    if (result.isDelayed && result.resumeAt) {
      await db.workflowLog.create({
        data: {
          runId: run.id,
          stepId: step.id,
          stepNumber: step.stepNumber,
          status: 'WAITING',
          input: ctx.currentPayload,
          output: result.output || {},
          durationMs,
        },
      });

      await db.workflowRun.update({
        where: { id: run.id },
        data: {
          status: 'PAUSED_DELAY',
          // 0 = nothing left after the delay; the resume completes the run
          currentStepNumber: following ?? 0,
          currentPayload,
          resumeAt: result.resumeAt,
        },
      });
      return;
    }

    // Handle Failure
    if (!result.success) {
      await db.workflowLog.create({
        data: {
          runId: run.id,
          stepId: step.id,
          stepNumber: step.stepNumber,
          status: 'FAILED',
          input: ctx.currentPayload,
          output: result.output || {},
          error: result.error || 'Step failed',
          durationMs,
        },
      });

      await db.workflowRun.update({
        where: { id: run.id },
        data: {
          status: 'FAILED',
          currentStepNumber: step.stepNumber,
          completedAt: new Date(),
          error: result.error || 'Step failed',
        },
      });
      return;
    }

    // Success step
    if (result.output) {
      currentPayload = { ...currentPayload, [`step_${step.stepNumber}`]: result.output };
    }

    await db.workflowLog.create({
      data: {
        runId: run.id,
        stepId: step.id,
        stepNumber: step.stepNumber,
        status: 'SUCCESS',
        input: ctx.currentPayload,
        output: result.output || {},
        durationMs,
      },
    });

    step = following === null ? undefined : stepsByNumber.get(following);
  }

  // Workflow completed
  await db.workflowRun.update({
    where: { id: run.id },
    data: {
      status: 'COMPLETED',
      currentPayload,
      completedAt: new Date(),
    },
  });
}

function executeDelay(ctx: StepExecutionContext): StepExecutionResult {
  const { amount = 1, unit = 'minutes', untilTimestamp } = ctx.stepConfig;

  let resumeAt: Date;
  if (untilTimestamp) {
    resumeAt = new Date(untilTimestamp);
  } else {
    resumeAt = new Date(Date.now() + durationMs(amount, unit));
  }

  return {
    success: true,
    isDelayed: true,
    resumeAt,
    output: { resumeAt: resumeAt.toISOString(), status: 'SCHEDULED' },
  };
}

async function executeSendEmail(ctx: StepExecutionContext, contact?: any): Promise<StepExecutionResult> {
  const { templateId, emailSubject, emailBody, toEmail, fromName } = ctx.stepConfig;

  let targetEmail = toEmail || ctx.currentPayload.email || ctx.triggerPayload.email || contact?.email;
  if (!targetEmail) {
    return { success: false, error: 'Recipient email is missing in step payload' };
  }

  // Never email someone who opted out, bounced, or whose address is known to be invalid.
  const blockedReason = await whyNotSendable(String(targetEmail));
  if (blockedReason) {
    return { success: true, output: { skipped: true, reason: blockedReason } };
  }

  let subject = emailSubject || '';
  let html = emailBody || '';

  if (templateId) {
    const template = await db.emailTemplate.findUnique({ where: { id: templateId } });
    if (template) {
      subject = subject || template.subject;
      html = html || template.htmlContent;
    }
  }

  if (!subject || !html) {
    return { success: false, error: 'Subject and HTML content required for Send Email step' };
  }

  // Merge context with complete captured webhook contact data: name, email, phone, custom fields
  const recipient = {
    contactId: contact?.id ?? ctx.contactId ?? null,
    email: targetEmail,
    firstName: ctx.currentPayload.firstName || contact?.firstName || '',
    lastName: ctx.currentPayload.lastName || contact?.lastName || '',
    phone: ctx.currentPayload.phone || contact?.phone || '',
    customFields: {
      ...(contact?.customFields as Record<string, any> || {}),
      ...(ctx.triggerPayload as Record<string, any> || {}),
      ...(ctx.currentPayload as Record<string, any> || {}),
    },
  };

  const outbox = await openOutbox();
  const result = await outbox.deliver(
    recipient,
    { subject, html, fromName },
    { kind: 'WORKFLOW', workflowRunId: ctx.runId, workflowId: ctx.workflowId }
  );

  if (!result.ok) {
    return { success: false, error: result.error || 'Failed to dispatch email' };
  }

  return {
    success: true,
    output: { to: targetEmail, subject: result.subject, provider: result.provider, messageId: result.messageId },
  };
}

async function executeAssignTag(ctx: StepExecutionContext, contact?: any): Promise<StepExecutionResult> {
  const { tagName, tagId } = ctx.stepConfig;
  if (!tagName && !tagId) {
    return { success: true, output: { note: 'No tag specified in step config' } };
  }

  const email = ctx.currentPayload.email || ctx.triggerPayload.email || contact?.email;
  if (!email) return { success: false, error: 'Email missing to assign tag' };

  const source = { kind: 'WORKFLOW', workflowId: ctx.workflowId } as const;
  const targetContact =
    contact ||
    (
      await contactIntake.capture(
        {
          email,
          firstName: ctx.currentPayload.firstName,
          lastName: ctx.currentPayload.lastName,
          phone: ctx.currentPayload.phone,
          customFields: ctx.currentPayload,
        },
        source
      )
    ).contact;

  const tagged =
    (tagId ? await contactIntake.tag(targetContact.id, { id: tagId }, source) : null) ||
    (tagName ? await contactIntake.tag(targetContact.id, { name: tagName }, source) : null);

  if (!tagged) {
    return { success: false, error: 'Target tag could not be found or created' };
  }

  return { success: true, output: { contactId: targetContact.id, tagId: tagged.tagId, added: tagged.added } };
}

async function executeRemoveTag(ctx: StepExecutionContext, contact?: any): Promise<StepExecutionResult> {
  const { tagName, tagId } = ctx.stepConfig;
  if (!tagName && !tagId) return { success: true, output: { note: 'No tag specified' } };

  const email = ctx.currentPayload.email || ctx.triggerPayload.email || contact?.email;
  if (!email) return { success: false, error: 'Email missing' };

  const targetContact = contact || (await db.contact.findUnique({ where: { email } }));
  if (!targetContact) return { success: true, output: { note: 'Contact not found' } };

  let tag: { id: string; name: string } | null = null;
  if (tagId) tag = await db.tag.findUnique({ where: { id: tagId } });
  if (!tag && tagName) tag = await db.tag.findUnique({ where: { name: tagName } });

  if (tag) {
    await contactIntake.untag(targetContact.id, tag.id);
  }

  return { success: true, output: { email, removedTag: tag?.name || tagName } };
}

async function executeHttpRequest(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const rawUrl = ctx.stepConfig.url || ctx.stepConfig.webhookUrl;
  const method = (ctx.stepConfig.method || ctx.stepConfig.webhookMethod || 'POST') as any;
  const headers = ctx.stepConfig.headers || {};
  const body = ctx.stepConfig.body;

  if (!rawUrl) return { success: false, error: 'URL is required for HTTP Request action' };

  // SSRF Protection: validate schema, reject private/loopback/cloud metadata ranges
  const validation = validateOutgoingUrl(rawUrl);
  if (!validation.allowed || !validation.url) {
    return { success: false, error: `Invalid destination URL: ${validation.reason}` };
  }

  try {
    const res = await fetch(validation.url.toString(), {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: method !== 'GET' ? (body ? JSON.stringify(body) : JSON.stringify(ctx.currentPayload)) : undefined,
      signal: AbortSignal.timeout(10000), // 10s request timeout
    });

    let resData: any;
    try {
      resData = await res.json();
    } catch {
      resData = await res.text();
    }

    if (!res.ok) {
      return { success: false, error: `HTTP ${res.status}: ${JSON.stringify(resData)}` };
    }

    return { success: true, output: { statusCode: res.status, response: resData } };
  } catch (err: any) {
    return { success: false, error: err.message || 'HTTP request failed' };
  }
}

function executeConditionalFilter(ctx: StepExecutionContext, contact?: any): StepExecutionResult {
  const { filterField = 'status', filterOperator = 'equals', filterValue = '' } = ctx.stepConfig;

  let actualValue: any = null;
  if (filterField === 'status') {
    actualValue = contact?.status || ctx.currentPayload.status;
  } else if (filterField === 'engagementScore') {
    actualValue = contact?.engagementScore || 3;
  } else if (filterField === 'phone') {
    actualValue = contact?.phone || ctx.currentPayload.phone;
  } else if (filterField === 'email') {
    actualValue = contact?.email || ctx.currentPayload.email;
  } else {
    actualValue = ctx.currentPayload[filterField] ?? contact?.customFields?.[filterField];
  }

  let passed = false;
  const actualStr = String(actualValue ?? '').toLowerCase();
  const targetStr = String(filterValue).toLowerCase();

  if (filterField === 'phone' && (!filterValue || targetStr === 'true' || targetStr === 'yes')) {
    passed = Boolean(actualValue && String(actualValue).trim().length > 0);
  } else if (filterField === 'status' && !filterValue) {
    passed = actualStr === 'subscribed' || actualStr === 'active';
  } else {
    switch (filterOperator) {
      case 'equals':
        passed = actualStr === targetStr;
        break;
      case 'not_equals':
        passed = actualStr !== targetStr;
        break;
      case 'contains':
        passed = actualStr.includes(targetStr);
        break;
      case 'greater_than':
        passed = parseFloat(actualStr) > parseFloat(targetStr);
        break;
      case 'less_than':
        passed = parseFloat(actualStr) < parseFloat(targetStr);
        break;
      default:
        passed = actualStr === targetStr;
    }
  }

  return {
    success: true,
    branch: passed ? 'yes' : 'no',
    output: { filterField, filterOperator, filterValue, actualValue, passed },
  };
}

function executeAbSplit(ctx: StepExecutionContext): StepExecutionResult {
  const splitPercent = Number(ctx.stepConfig.splitPercent ?? 50);
  const branch = Math.random() * 100 < splitPercent ? 'a' : 'b';
  return { success: true, branch, output: { splitPercent, variant: branch.toUpperCase() } };
}

async function executeListStatus(ctx: StepExecutionContext, contact?: any): Promise<StepExecutionResult> {
  const listId = ctx.stepConfig.listId;
  const email = contact?.email || ctx.currentPayload.email || ctx.triggerPayload.email;
  const target = contact || (email ? await db.contact.findUnique({ where: { email } }) : null);
  if (!listId || !target) {
    return { success: true, branch: 'not_in_list', output: { listId, reason: !listId ? 'No list selected' : 'Contact not found' } };
  }

  // "Lists" on the canvas are tags or saved segments.
  let inList = false;
  const tag = await db.tag.findUnique({ where: { id: listId } });
  if (tag) {
    inList = (await db.contactTag.count({ where: { contactId: target.id, tagId: tag.id } })) > 0;
  } else {
    const segment = await db.audienceSegment.findUnique({ where: { id: listId } });
    if (segment) {
      const where = buildSegmentWhereClause((segment.filterConfig as Record<string, any>) || {});
      inList = (await db.contact.count({ where: { AND: [{ id: target.id }, where] } })) > 0;
    }
  }

  const branch = !inList ? 'not_in_list' : target.status === 'SUBSCRIBED' ? 'active' : 'non_active';
  return { success: true, branch, output: { listId, status: target.status, branch } };
}


/** Why an address must not be emailed by a workflow, or null when it may be. */
async function whyNotSendable(email: string): Promise<string | null> {
  const address = email.trim().toLowerCase();
  const [suppression, contact] = await Promise.all([
    db.suppression.findUnique({ where: { email: address }, select: { reason: true } }),
    db.contact.findUnique({ where: { email: address }, select: { status: true, emailValidation: true } }),
  ]);
  if (suppression) return `Address is on the suppression list (${suppression.reason.toLowerCase()})`;
  if (contact && contact.status !== 'SUBSCRIBED') return `Contact is ${contact.status.toLowerCase()}`;
  if (contact?.emailValidation === 'INVALID') return 'Address failed email validation';
  return null;
}
