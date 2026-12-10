export { fetchKnownFingerprint } from './api/fetchKnownFingerprint'
export { sanitizeAttachedLogExtract } from './api/sanitizeAttachedLogExtract'
export { saveFeedbackDraft, type SaveFeedbackDraftInput } from './api/saveFeedbackDraft'
export { sendFeedbackDraft } from './api/sendFeedbackDraft'
export {
  feedbackFormDe,
  feedbackFormEn,
  translationKeys as feedbackFormTranslationKeys
} from './i18n'
export {
  buildLogExcerptPayload,
  type BuildLogExcerptPayloadInput
} from './model/buildLogExcerptPayload'
export { clampFeedbackNotes, FEEDBACK_NOTES_MAX_LENGTH } from './model/notesLimits'
export { notifyFeedbackFailureRecovery } from './model/notifyFeedbackFailureRecovery'
export {
  getLastFeedbackKindChoice,
  rememberFeedbackKindChoice,
  resetLastFeedbackKindChoice,
  resolveDefaultFeedbackKind,
  type ResolveDefaultFeedbackKindInput
} from './model/resolveDefaultFeedbackKind'
export {
  type KnownStatusDisplay,
  knownStatusLabelKey,
  resolveKnownStatusDisplay
} from './model/resolveKnownStatusDisplay'
export {
  type AttachmentErrorReason,
  type AttachmentState,
  type DraftSaveFeedback,
  type DraftSendFeedback,
  FEEDBACK_FEATURE_TEXT_MAX_LENGTH,
  type LoadKnownFingerprint,
  type SanitizeLogExtractFn,
  type SaveFeedbackDraftFn,
  type SendFeedbackDraftFn,
  useFeedbackForm,
  type UseFeedbackFormOptions
} from './model/useFeedbackForm'
export {
  closeFeedbackForm,
  dismissFeedbackRecoveryOffer,
  type FeedbackFormOpenContext,
  type FeedbackFormOpenSource,
  offerFeedbackAfterFailure,
  openFeedbackForm,
  openFeedbackFormFromRecovery,
  resetFeedbackFormLauncher,
  useFeedbackFormLauncher
} from './model/useFeedbackFormLauncher'
export {
  clearFeedbackToast,
  type FeedbackToastKind,
  type FeedbackToastState,
  resetFeedbackToast,
  showFeedbackToast,
  useFeedbackToast
} from './model/useFeedbackToast'
export { default as FeedbackForm } from './ui/FeedbackForm.vue'
export { default as FeedbackFormPanel } from './ui/FeedbackFormPanel.vue'
export { default as FeedbackStatusBar } from './ui/FeedbackStatusBar.vue'
export { default as FeedbackToast } from './ui/FeedbackToast.vue'
