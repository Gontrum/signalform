<script setup lang="ts">
import { computed } from 'vue'

import type { AudioQuality } from '@signalform/shared'
import { useI18nStore } from '@/app/i18nStore'
import { getSourceLabel } from '@/utils/sourceInfo'

interface Props {
  readonly source: 'local' | 'qobuz' | 'tidal' | 'unknown'
  readonly quality?: AudioQuality
}

const props = defineProps<Props>()

const i18nStore = useI18nStore()
// Reading `i18nStore.t` per call (rather than capturing it once) is what makes the
// labels follow a language switch.
const t = (key: import('@/i18n').MessageKey): string => i18nStore.t(key)

// Format sample rate: 96000 → "96", 44100 → "44.1" (industry-standard display)
const formatSampleRate = (hz: number): string => {
  const khz = hz / 1000
  return Number.isInteger(khz) ? String(khz) : khz.toFixed(1)
}

// Display text: lossless → "FORMAT bitDepth/sampleRateKhz" (e.g. "FLAC 24/96")
//               lossy    → "FORMAT bitrateKbps" (e.g. "AAC 320", "MP3 128")
const badgeText = computed((): string => {
  if (props.quality) {
    if (props.quality.lossless) {
      const sampleRateStr = formatSampleRate(props.quality.sampleRate)
      if (props.quality.bitDepth) {
        // Preferred: bit-depth/sample-rate (e.g. "FLAC 24/96") — industry standard
        return `${props.quality.format} ${props.quality.bitDepth}/${sampleRateStr}`
      }
      // Fallback when bitDepth not available from LMS search API
      return `${props.quality.format} ${Math.round(props.quality.bitrate / 1000)}/${sampleRateStr}`
    }
    // Lossy: format + bitrate kbps only (no sample rate — "AAC 320", "MP3 128")
    return `${props.quality.format} ${Math.round(props.quality.bitrate / 1000)}`
  }
  return getSourceLabel(t, props.source)
})

// Color tier: 'lossless' | 'high' | 'standard'
type QualityTier = 'lossless' | 'high' | 'standard'

const qualityTier = computed((): QualityTier => {
  if (props.quality?.lossless) return 'lossless'
  if (props.quality && props.quality.bitrate >= 256000) return 'high' // ≥ 256kbps
  return 'standard'
})

// Tinted tiers need the "-content" text tokens, see main.css for the reason.
const badgeClasses = computed((): string => {
  const tierClasses: Record<QualityTier, string> = {
    lossless: 'bg-success/10 text-success-content',
    high: 'bg-warning/10 text-warning-content',
    standard: 'bg-surface-sunken text-text-muted',
  }
  return tierClasses[qualityTier.value]
})

// The lossless variant is a whole sentence of its own, not "Quality: …" plus an
// appended qualifier — German fronts the adjective ("Verlustfreie Qualität: …").
const ariaLabel = computed((): string => {
  if (props.quality) {
    const key = props.quality.lossless ? 'quality.ariaLabelLossless' : 'quality.ariaLabel'
    return t(key).replace('{quality}', badgeText.value)
  }
  return t('quality.sourceAriaLabel').replace('{source}', badgeText.value)
})
</script>

<template>
  <span
    v-if="source !== 'unknown' || quality"
    data-testid="quality-badge"
    role="img"
    :aria-label="ariaLabel"
    :class="[
      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
      badgeClasses,
    ]"
  >
    <span class="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
    {{ badgeText }}
  </span>
</template>
