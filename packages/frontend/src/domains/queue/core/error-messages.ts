import { createActionErrorMessage } from '@/domains/shared/core/error-messages'
import type { MessageKey } from '@/i18n'
import type { SourceTranslator } from '@/utils/sourceInfo'
import type { QueueMutationError } from './types'

export type QueueOperation =
  'remove' | 'removeSelected' | 'reorder' | 'radioMode' | 'clear' | 'load'

const ACTION_KEYS: Readonly<Record<QueueOperation, MessageKey>> = {
  remove: 'queue.error.action.remove',
  removeSelected: 'queue.error.action.remove',
  reorder: 'queue.error.action.reorder',
  radioMode: 'queue.error.action.radioMode',
  clear: 'queue.error.action.clear',
  load: 'queue.error.action.load',
}

export const createQueueErrorMessage = (
  t: SourceTranslator,
  error: QueueMutationError,
  operation: QueueOperation,
): string => createActionErrorMessage(t, error, ACTION_KEYS[operation])
