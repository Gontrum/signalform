import type { BaseApiError, ServerError, ValidationError } from './api-errors'
import type { MessageKey } from '@/i18n'
import type { SourceTranslator } from '@/utils/sourceInfo'

export type ActionError = BaseApiError | ValidationError

const HTTP_CONFLICT = 409

// The radio mode route forwards the LMS client's own messages, hence two spellings each.
const UNREACHABLE_MESSAGES: readonly string[] = ['Cannot connect to music server', 'fetch failed']
const TIMEOUT_MESSAGES: readonly string[] = ['did not respond', 'LMS connection timeout']

const includesAny = (message: string, fragments: readonly string[]): boolean =>
  fragments.some((fragment) => message.includes(fragment))

const getServerReasonKey = ({ status, message }: ServerError): MessageKey => {
  if (status === HTTP_CONFLICT) {
    return 'requestError.reason.retry'
  }

  if (includesAny(message, UNREACHABLE_MESSAGES)) {
    return 'requestError.reason.unreachable'
  }

  if (includesAny(message, TIMEOUT_MESSAGES)) {
    return 'requestError.reason.timeout'
  }

  return 'requestError.reason.failed'
}

const getReasonKey = (error: ActionError): MessageKey => {
  switch (error.type) {
    case 'TIMEOUT_ERROR':
      return 'requestError.reason.timeout'
    case 'NETWORK_ERROR':
      return 'requestError.reason.network'
    case 'SERVER_ERROR':
      return getServerReasonKey(error)
    case 'VALIDATION_ERROR':
      return 'requestError.reason.invalidRequest'
    case 'ABORT_ERROR':
      return 'requestError.reason.cancelled'
    case 'PARSE_ERROR':
      return 'requestError.reason.retry'
  }
}

export const createActionErrorMessage = (
  t: SourceTranslator,
  error: ActionError,
  actionKey: MessageKey,
): string =>
  t('requestError.message')
    .replace('{action}', t(actionKey))
    .replace('{reason}', t(getReasonKey(error)))
