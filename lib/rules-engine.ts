import { db } from '@/lib/db';
import { sequenceStepDueAt } from '@/lib/scheduling/delay';
import { contactIntake } from '@/lib/contacts/intake';

export type EventTriggerType =
  | 'FORM_SUBMITTED'
  | 'TAG_ADDED'
  | 'LINK_CLICKED'
  | 'CONTACT_SUBSCRIBED'
  | 'SEQUENCE_COMPLETED';

export type RuleActionType =
  | 'ADD_TAG'
  | 'REMOVE_TAG'
  | 'SUBSCRIBE_SEQUENCE'
  | 'UNSUBSCRIBE';

export interface DispatchEventParams {
  type: EventTriggerType;
  contactId: string;
  formId?: string;
  tagId?: string;
  linkTriggerId?: string;
  sequenceId?: string;
}

export async function dispatchAutomationEvent(params: DispatchEventParams) {
  const { type, contactId, formId, tagId, linkTriggerId, sequenceId } = params;

  try {
    // Find all active rules matching this trigger type
    const rules = await db.automationRule.findMany({
      where: {
        triggerType: type,
        isActive: true,
      },
    });

    if (!rules || rules.length === 0) return;

    for (const rule of rules) {
      const config = (rule.triggerConfig || {}) as Record<string, any>;

      // Check filter conditions
      let matches = true;

      if (type === 'FORM_SUBMITTED') {
        if (config.formId && config.formId !== 'ANY' && config.formId !== formId) {
          matches = false;
        }
      } else if (type === 'TAG_ADDED') {
        if (config.tagId && config.tagId !== 'ANY' && config.tagId !== tagId) {
          matches = false;
        }
      } else if (type === 'LINK_CLICKED') {
        if (config.linkTriggerId && config.linkTriggerId !== 'ANY' && config.linkTriggerId !== linkTriggerId) {
          matches = false;
        }
      } else if (type === 'SEQUENCE_COMPLETED') {
        if (config.sequenceId && config.sequenceId !== 'ANY' && config.sequenceId !== sequenceId) {
          matches = false;
        }
      }

      if (!matches) continue;

      // Execute action
      const actionConfig = (rule.actionConfig || {}) as Record<string, any>;
      await executeRuleAction(rule.actionType, actionConfig, contactId);

      // Increment runs count
      await db.automationRule.update({
        where: { id: rule.id },
        data: { runsCount: { increment: 1 } },
      });
    }
  } catch (error) {
    console.error('Failed to dispatch automation event:', error);
  }
}

async function executeRuleAction(
  actionType: string,
  actionConfig: Record<string, any>,
  contactId: string
) {
  switch (actionType) {
    case 'ADD_TAG': {
      if (!actionConfig.tagId) return;
      // Fires TAG_ADDED only when the tag is new, so tag-on-tag rules can't loop.
      await contactIntake.tag(contactId, { id: actionConfig.tagId }, { kind: 'RULE' });
      break;
    }

    case 'REMOVE_TAG': {
      if (!actionConfig.tagId) return;
      await contactIntake.untag(contactId, actionConfig.tagId);
      break;
    }

    case 'SUBSCRIBE_SEQUENCE': {
      const targetSequenceId = actionConfig.sequenceId;
      if (!targetSequenceId) return;

      // Check if sequence exists and has emails
      const sequence = await db.sequence.findUnique({
        where: { id: targetSequenceId },
        include: { emails: { orderBy: { order: 'asc' }, take: 1 } },
      });
      if (!sequence) return;

      // Someone already in the sequence, or done with it, is not started over: they would get the same emails twice.
      const current = await db.sequenceSubscriber.findUnique({
        where: { sequenceId_contactId: { sequenceId: targetSequenceId, contactId } },
        select: { status: true },
      });
      if (current?.status === 'ACTIVE' || current?.status === 'COMPLETED') return;

      const firstEmail = sequence.emails[0];
      const nextSendAt = sequenceStepDueAt(firstEmail, new Date());

      await db.sequenceSubscriber.upsert({
        where: {
          sequenceId_contactId: {
            sequenceId: targetSequenceId,
            contactId,
          },
        },
        create: {
          sequenceId: targetSequenceId,
          contactId,
          currentStep: 0,
          status: 'ACTIVE',
          nextSendAt,
        },
        update: {
          status: 'ACTIVE',
          currentStep: 0,
          nextSendAt,
        },
      });
      break;
    }

    case 'UNSUBSCRIBE': {
      await db.contact.update({
        where: { id: contactId },
        data: { status: 'UNSUBSCRIBED' },
      });
      break;
    }

    default:
      console.warn('Unknown rule action type:', actionType);
  }
}
