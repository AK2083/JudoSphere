<script setup lang="ts">
import { computed } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'

import { useTranslation } from '@shared/api'

import translationKeys from '../i18n/keys'
import {
  clearFeedbackToast,
  type FeedbackToastKind,
  useFeedbackToast
} from '../model/useFeedbackToast'

const { t } = useTranslation()
const { toast } = useFeedbackToast()

const messageKey = computed(() => {
  const kind = toast.value?.kind
  if (kind == null) {
    return null
  }
  return toastMessageKey(kind)
})

function toastMessageKey(kind: FeedbackToastKind): string {
  switch (kind) {
    case 'feature_saved':
      return translationKeys.toastFeatureSaved
    case 'feature_sent':
      return translationKeys.toastFeatureSent
    case 'bug_sent':
      return translationKeys.toastBugSent
  }
}
</script>

<template>
  <div
    v-if="toast != null && messageKey != null"
    :key="toast.id"
    class="feedback-toast"
    role="status"
    aria-live="polite"
    data-testid="feedback-toast"
    :data-toast-kind="toast.kind"
  >
    <p class="feedback-toast__message">{{ t(messageKey) }}</p>
    <button
      type="button"
      class="feedback-toast__dismiss"
      data-testid="feedback-toast-dismiss"
      :aria-label="t(translationKeys.toastDismiss)"
      :title="t(translationKeys.toastDismiss)"
      @click="clearFeedbackToast"
    >
      <XMarkIcon class="feedback-toast__dismiss-icon" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.feedback-toast {
  --feedback-toast-green: #1f7a3f;
  position: fixed;
  z-index: 60;
  right: 1rem;
  bottom: calc(2.5rem + env(safe-area-inset-bottom, 0px));
  display: flex;
  gap: 0.65rem;
  align-items: flex-start;
  max-width: min(24rem, calc(100vw - 2rem));
  padding: 0.75rem 0.85rem;
  border: 1px solid color-mix(in srgb, var(--feedback-toast-green) 45%, transparent);
  border-radius: 0.5rem;
  background: color-mix(in srgb, var(--feedback-toast-green) 16%, var(--js-color-surface, #ffffff));
  color: var(--js-color-fg, #000000);
  box-shadow: 0 0.5rem 1.25rem color-mix(in srgb, var(--feedback-toast-green) 18%, transparent);
  cursor: default;
}

.feedback-toast__message {
  margin: 0;
  flex: 1 1 auto;
  font-size: 0.875rem;
  line-height: 1.35;
}

.feedback-toast__dismiss {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0.3rem;
  background: transparent;
  color: color-mix(in srgb, var(--feedback-toast-green) 80%, var(--js-color-fg, #000000));
  cursor: pointer;
}

.feedback-toast__dismiss-icon {
  display: block;
  width: 1rem;
  height: 1rem;
  color: inherit;
  stroke: currentColor;
  fill: none;
}

.feedback-toast__dismiss:hover,
.feedback-toast__dismiss:focus-visible {
  color: var(--js-color-fg, #000000);
  outline: 2px solid color-mix(in srgb, var(--feedback-toast-green) 55%, transparent);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: no-preference) {
  .feedback-toast {
    animation: feedback-toast-in 180ms ease-out;
  }
}

@keyframes feedback-toast-in {
  from {
    opacity: 0;
    transform: translateY(0.4rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
