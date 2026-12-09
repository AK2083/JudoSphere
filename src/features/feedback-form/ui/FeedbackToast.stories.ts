import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { expect, within } from 'storybook/test'

import { LanguageCode } from '@shared/lib'

import { feedbackFormEn } from '../i18n'
import { resetFeedbackToast, showFeedbackToast } from '../model/useFeedbackToast'
import FeedbackToast from './FeedbackToast.vue'

const meta = {
  title: 'features/feedback-form/FeedbackToast',
  component: FeedbackToast,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    a11y: { test: 'todo' }
  },
  decorators: [
    () => {
      resetFeedbackToast()
      showFeedbackToast('feature_saved', 0)
      return {
        template: '<div style="min-height:40vh;background:inherit"><story /></div>'
      }
    }
  ]
} satisfies Meta<typeof FeedbackToast>

export default meta
type Story = StoryObj<typeof meta>

export const FeatureSaved: Story = {
  globals: { locale: LanguageCode.EN, viewport: { value: 'desktop', isRotated: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('feedback-toast')).toHaveTextContent(
      feedbackFormEn.toastFeatureSaved
    )
  }
}

export const FeatureSent: Story = {
  globals: { locale: LanguageCode.EN, viewport: { value: 'desktop', isRotated: false } },
  decorators: [
    () => {
      resetFeedbackToast()
      showFeedbackToast('feature_sent', 0)
      return {
        template: '<div style="min-height:40vh;background:inherit"><story /></div>'
      }
    }
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('feedback-toast')).toHaveAttribute(
      'data-toast-kind',
      'feature_sent'
    )
  }
}
