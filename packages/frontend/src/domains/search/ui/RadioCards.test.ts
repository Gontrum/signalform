import { beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { useI18nStore } from '@/app/i18nStore'
import { setupTestEnv } from '@/test-utils'
import RadioCards from './RadioCards.vue'

const PERSONAL = '[data-testid="personal-radio-button"]'
const LOVED = '[data-testid="loved-radio-button"]'
const CARDS = '[data-testid="radio-cards"]'
const HINT = '[data-testid="radio-profile-listenbrainz-hint"]'

type Props = InstanceType<typeof RadioCards>['$props']

const mountCards = (props: Partial<Props> = {}): VueWrapper =>
  mount(RadioCards, {
    props: { isAvailable: true, isPersonalStarting: false, isLovedStarting: false, ...props },
  })

const nameOf = (button: Element): string => {
  const spoken = new DOMParser().parseFromString(button.outerHTML, 'text/html').body
  spoken.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
  return (spoken.textContent ?? '').trim()
}

const nameAndDescription = (wrapper: VueWrapper, card: string): readonly string[] => {
  const button = wrapper.get(card)
  const descriptionId = button.attributes('aria-describedby') ?? ''
  return [nameOf(button.element), wrapper.get(`[id="${descriptionId}"]`).text()]
}

const TEXTS = [
  {
    language: 'en',
    personal: ['Personal Radio', 'Music that fits what you listen to'],
    loved: ['Loved Tracks Radio', 'Your loved tracks in random order'],
    starting: 'Starting…',
    hint: 'ListenBrainz is not set up. Add your ListenBrainz username in Settings.',
  },
  {
    language: 'de',
    personal: ['Persönliches Radio', 'Musik passend zu dem, was du hörst'],
    loved: ['Lieblingstitel-Radio', 'Deine Lieblingstitel in zufälliger Folge'],
    starting: 'Wird gestartet…',
    hint: 'ListenBrainz ist nicht eingerichtet. Trage in den Einstellungen deinen ListenBrainz-Namen ein.',
  },
] as const

describe('RadioCards', () => {
  beforeEach(() => {
    setupTestEnv()
  })

  describe.each(TEXTS)('in $language', ({ language, personal, loved, starting, hint }) => {
    beforeEach(() => {
      useI18nStore().setLanguage(language)
    })

    it('names the section by its heading', () => {
      const wrapper = mountCards()
      const heading = wrapper.get('h2')

      expect(heading.text()).toBe('Radio')
      expect(wrapper.get('section').attributes('aria-labelledby')).toBe(heading.attributes('id'))
    })

    it('names each card by its title and describes it by its description', () => {
      const wrapper = mountCards()

      expect(nameAndDescription(wrapper, PERSONAL)).toEqual(personal)
      expect(nameAndDescription(wrapper, LOVED)).toEqual(loved)
    })

    it('replaces only the title of the personal radio while it starts', () => {
      const wrapper = mountCards({ isPersonalStarting: true })

      expect(nameAndDescription(wrapper, PERSONAL)).toEqual([starting, personal[1]])
      expect(nameAndDescription(wrapper, LOVED)).toEqual(loved)
    })

    it('replaces only the title of the loved tracks radio while it starts', () => {
      const wrapper = mountCards({ isLovedStarting: true })

      expect(nameAndDescription(wrapper, PERSONAL)).toEqual(personal)
      expect(nameAndDescription(wrapper, LOVED)).toEqual([starting, loved[1]])
    })

    it('shows the hint alone below the heading when no radio is available', () => {
      const wrapper = mountCards({
        isAvailable: false,
        hintKey: 'playlists.import.errorDiscoveryNotConfigured',
      })

      expect(wrapper.get('h2 + p').text()).toBe(hint)
      expect(wrapper.find(CARDS).exists()).toBe(false)
    })
  })

  it('shows no hint without a key', () => {
    expect(mountCards().find(HINT).exists()).toBe(false)
  })

  it('shows the hint between heading and cards when both apply', () => {
    const wrapper = mountCards({ hintKey: 'settings.profileNoListenBrainz' })

    expect(wrapper.find(`h2 + ${HINT} + ${CARDS}`).exists()).toBe(true)
  })

  it.each([
    { card: PERSONAL, other: LOVED, starting: { isPersonalStarting: true } },
    { card: LOVED, other: PERSONAL, starting: { isLovedStarting: true } },
  ])('disables only $card while it starts', ({ card, other, starting }) => {
    const wrapper = mountCards(starting)

    expect(wrapper.get(card).attributes('disabled')).toBeDefined()
    expect(wrapper.get(other).attributes('disabled')).toBeUndefined()
  })

  it.each([
    { card: PERSONAL, event: 'startPersonal', other: 'startLoved' },
    { card: LOVED, event: 'startLoved', other: 'startPersonal' },
  ])('emits $event once when $card is clicked', async ({ card, event, other }) => {
    const wrapper = mountCards()

    await wrapper.get(card).trigger('click')

    expect(wrapper.emitted(event)).toEqual([[]])
    expect(wrapper.emitted(other)).toBeUndefined()
  })

  it('emits nothing from a card that is starting', async () => {
    const wrapper = mountCards({ isPersonalStarting: true })

    await wrapper.get(PERSONAL).trigger('click')

    expect(wrapper.emitted('startPersonal')).toBeUndefined()
  })

  it('hides the icons from screen readers', () => {
    const icons = mountCards().findAll('svg')

    expect(icons.map((icon) => icon.attributes('aria-hidden'))).toEqual(['true', 'true'])
  })
})
