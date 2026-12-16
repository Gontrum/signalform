<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18nStore } from '@/app/i18nStore'
import type { MessageKey } from '@/i18n'
import { BUTTON_SECONDARY_CLASS } from '@/platform/ui/buttons'

const props = defineProps<{
  readonly isAvailable: boolean
  readonly isPersonalStarting: boolean
  readonly isLovedStarting: boolean
  readonly hintKey?: MessageKey
}>()

const emit = defineEmits<{
  (event: 'startPersonal'): void
  (event: 'startLoved'): void
}>()

type RadioCard = {
  readonly testId: string
  readonly titleKey: MessageKey
  readonly startingKey: MessageKey
  readonly descriptionKey: MessageKey
  readonly isStarting: boolean
  readonly iconPath: string
  readonly start: () => void
}

const i18nStore = useI18nStore()
const t = (key: MessageKey): string => i18nStore.t(key)

const id = useId()

const cards = computed<readonly RadioCard[]>(() => [
  {
    testId: 'personal-radio-button',
    titleKey: 'home.personalRadio',
    startingKey: 'home.personalRadioStarting',
    descriptionKey: 'home.personalRadioDescription',
    isStarting: props.isPersonalStarting,
    iconPath:
      'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3',
    start: () => emit('startPersonal'),
  },
  {
    testId: 'loved-radio-button',
    titleKey: 'home.lovedRadio',
    startingKey: 'home.lovedRadioStarting',
    descriptionKey: 'home.lovedRadioDescription',
    isStarting: props.isLovedStarting,
    iconPath:
      'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z',
    start: () => emit('startLoved'),
  },
])
</script>

<template>
  <section data-testid="radio-section" class="mt-6 space-y-4" :aria-labelledby="`${id}-heading`">
    <h2 :id="`${id}-heading`" class="text-lg font-semibold text-neutral-900">
      {{ t('home.radioHeading') }}
    </h2>

    <p
      v-if="hintKey !== undefined"
      class="max-w-sm text-xs text-neutral-500"
      data-testid="radio-profile-listenbrainz-hint"
    >
      {{ t(hintKey) }}
    </p>

    <div v-if="isAvailable" data-testid="radio-cards" class="grid gap-3 sm:grid-cols-2">
      <button
        v-for="card in cards"
        :key="card.testId"
        type="button"
        :data-testid="card.testId"
        :disabled="card.isStarting"
        :class="BUTTON_SECONDARY_CLASS"
        :aria-describedby="`${id}-${card.testId}-description`"
        @click="card.start"
      >
        <span class="flex w-full items-center gap-3 py-1 text-left">
          <svg
            class="h-6 w-6 shrink-0 text-neutral-500"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              :d="card.iconPath"
            />
          </svg>
          <span class="min-w-0">
            <span class="grid font-semibold text-neutral-900">
              <span data-testid="radio-card-title" class="col-start-1 row-start-1">
                {{ t(card.isStarting ? card.startingKey : card.titleKey) }}
              </span>
              <!-- Holds the height where the title wraps and the shorter text does not. -->
              <span
                v-if="card.isStarting"
                aria-hidden="true"
                class="invisible col-start-1 row-start-1"
              >
                {{ t(card.titleKey) }}
              </span>
            </span>
            <!-- Hidden to stay out of the button's name; aria-describedby reads it all the same. -->
            <span
              :id="`${id}-${card.testId}-description`"
              aria-hidden="true"
              data-testid="radio-card-description"
              class="block text-xs font-normal text-neutral-500"
            >
              {{ t(card.descriptionKey) }}
            </span>
          </span>
        </span>
      </button>
    </div>
  </section>
</template>
