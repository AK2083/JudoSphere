import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createI18n } from '@shared/api'
import { LanguageCode } from '@shared/lib'

import { feedbackFormDe, feedbackFormEn } from '../i18n'
import { resetFeedbackToast, showFeedbackToast } from '../model/useFeedbackToast'
import FeedbackToast from './FeedbackToast.vue'

function mountToast(locale: LanguageCode = LanguageCode.EN) {
  const i18n = createI18n({
    legacy: false,
    locale,
    fallbackLocale: LanguageCode.EN,
    messages: {
      de: { feedbackForm: feedbackFormDe },
      en: { feedbackForm: feedbackFormEn }
    }
  })

  return mount(FeedbackToast, {
    attachTo: document.body,
    global: {
      plugins: [i18n]
    }
  })
}

describe('FeedbackToast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetFeedbackToast()
    document.body.innerHTML = ''
  })

  afterEach(() => {
    resetFeedbackToast()
    vi.useRealTimers()
  })

  it('renders nothing until a toast is shown', () => {
    const wrapper = mountToast()
    expect(wrapper.find('[data-testid="feedback-toast"]').exists()).toBe(false)
    expect(wrapper.vm.messageKey).toBeNull()
    wrapper.unmount()
  })

  it('shows feature-sent copy and dismisses on click', async () => {
    const wrapper = mountToast()
    showFeedbackToast('feature_sent', 0)
    await vi.waitFor(() =>
      expect(wrapper.find('[data-testid="feedback-toast"]').exists()).toBe(true)
    )
    expect(wrapper.get('[data-testid="feedback-toast"]').attributes('data-toast-kind')).toBe(
      'feature_sent'
    )
    expect(wrapper.text()).toContain(feedbackFormEn.toastFeatureSent)
    const dismiss = wrapper.get('[data-testid="feedback-toast-dismiss"]')
    expect(dismiss.attributes('aria-label')).toBe(feedbackFormEn.toastDismiss)
    expect(dismiss.find('svg').exists()).toBe(true)
    expect(dismiss.text().trim()).toBe('')

    await dismiss.trigger('click')
    expect(wrapper.find('[data-testid="feedback-toast"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows German sent copy for feature and bug kinds', async () => {
    const wrapper = mountToast(LanguageCode.DE)

    showFeedbackToast('feature_sent', 0)
    await vi.waitFor(() => expect(wrapper.text()).toContain(feedbackFormDe.toastFeatureSent))

    showFeedbackToast('bug_sent', 0)
    await vi.waitFor(() => expect(wrapper.text()).toContain(feedbackFormDe.toastBugSent))

    wrapper.unmount()
  })
})
