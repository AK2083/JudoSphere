import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'

import { LanguageCode } from '@shared/lib'

import { feedbackFormDe, feedbackFormEn } from '../i18n'
import FeedbackForm from './FeedbackForm.vue'

const meta = {
  title: 'features/feedback-form/FeedbackForm',
  component: FeedbackForm,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    a11y: {
      test: 'todo'
    }
  },
  decorators: [
    () => ({
      template:
        '<div style="box-sizing:border-box;min-height:100%;width:100%;background:inherit"><story /></div>'
    })
  ]
} satisfies Meta<typeof FeedbackForm>

export default meta
type Story = StoryObj<typeof meta>

/** Default form with notes field and no linked fingerprint. */
export const Default: Story = {
  args: {
    knownStatusOverride: null
  },
  globals: {
    locale: LanguageCode.EN,
    viewport: { value: 'desktop', isRotated: false }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: feedbackFormEn.title })).toBeInTheDocument()
    await expect(canvas.getByText(feedbackFormEn.knownStatusNew)).toBeInTheDocument()
    await expect(canvas.getByTestId('feedback-form-attachment-status')).toHaveValue(
      feedbackFormEn.attachmentIdle
    )
  }
}

/** Known-status from the local cache shown in plain language. */
export const KnownStatus: Story = {
  args: {
    fingerprint: 'fp-demo-known',
    knownStatusOverride: 'known',
    initialNotes: 'Scoreboard froze while updating the pool sheet.',
    logExcerptRaw: '{"message":"pool sheet freeze","token":"should-redact"}',
    online: true
  },
  globals: {
    locale: LanguageCode.EN,
    viewport: { value: 'desktop', isRotated: false }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText(feedbackFormEn.knownStatusKnown)).toBeInTheDocument()
    // Auto-attach of `logExcerptRaw` is async; wait before asserting Send.
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: feedbackFormEn.sendAction })).toBeEnabled()
    )
  }
}

/** German chrome for the known-status + attach affordances. */
export const KnownStatusGerman: Story = {
  args: {
    fingerprint: 'fp-demo-known',
    knownStatusOverride: 'in_progress',
    logExcerptRaw: '{"message":"court desk"}'
  },
  globals: {
    locale: LanguageCode.DE,
    viewport: { value: 'desktop', isRotated: false }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('heading', { name: feedbackFormDe.title })).toBeInTheDocument()
    await expect(canvas.getByText(feedbackFormDe.knownStatusInProgress)).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: feedbackFormDe.attachAction }))
  }
}

/** Feature-request tab with required fields visible. */
export const FeatureRequest: Story = {
  args: {
    knownStatusOverride: null,
    initialKind: 'feature_request',
    openSource: 'status-bar'
  },
  globals: {
    locale: LanguageCode.EN,
    viewport: { value: 'desktop', isRotated: false }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('tab', { name: feedbackFormEn.kindFeatureRequest })
    ).toHaveAttribute('aria-selected', 'true')
    await expect(canvas.getByLabelText(feedbackFormEn.titleLabel)).toBeInTheDocument()
    await expect(canvas.getByLabelText(feedbackFormEn.featureDescriptionLabel)).toBeInTheDocument()
    await userEvent.type(canvas.getByLabelText(feedbackFormEn.titleLabel), 'Queue on LAN')
    await expect(
      canvas.getByRole('button', { name: feedbackFormEn.sendAction })
    ).toBeInTheDocument()
  }
}

/** Feature-request fields filled — Send ready while online. */
export const FeatureRequestSendReady: Story = {
  args: {
    knownStatusOverride: null,
    initialKind: 'feature_request',
    openSource: 'status-bar',
    online: true
  },
  globals: {
    locale: LanguageCode.EN,
    viewport: { value: 'desktop', isRotated: false }
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(canvas.getByLabelText(feedbackFormEn.titleLabel), 'Queue on LAN')
    await userEvent.type(
      canvas.getByLabelText(feedbackFormEn.featureDescriptionLabel),
      'Read-only queue on registration-desk clients.'
    )
    await expect(canvas.getByRole('button', { name: feedbackFormEn.sendAction })).toHaveAttribute(
      'aria-disabled',
      'false'
    )
  }
}
