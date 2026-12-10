import { computed, type MaybeRefOrGetter, onMounted, onUnmounted, ref, toValue, watch } from 'vue'

import type {
  FeedbackDraftKind,
  KnownFingerprint,
  KnownFingerprintStatus,
  ReportUploadSendResult
} from '@shared/api'

import { fetchKnownFingerprint } from '../api/fetchKnownFingerprint'
import { sanitizeAttachedLogExtract } from '../api/sanitizeAttachedLogExtract'
import { saveFeedbackDraft, type SaveFeedbackDraftInput } from '../api/saveFeedbackDraft'
import { sendFeedbackDraft } from '../api/sendFeedbackDraft'
import { buildLogExcerptPayload } from './buildLogExcerptPayload'
import { clampFeedbackNotes, FEEDBACK_NOTES_MAX_LENGTH } from './notesLimits'
import {
  type FeedbackFormOpenSource,
  rememberFeedbackKindChoice,
  resolveDefaultFeedbackKind
} from './resolveDefaultFeedbackKind'
import {
  type KnownStatusDisplay,
  knownStatusLabelKey,
  resolveKnownStatusDisplay
} from './resolveKnownStatusDisplay'

export { FEEDBACK_NOTES_MAX_LENGTH } from './notesLimits'
export type { FeedbackFormOpenSource } from './resolveDefaultFeedbackKind'

/** Max length for short feature-request text fields. */
export const FEEDBACK_FEATURE_TEXT_MAX_LENGTH = 500

/** Loader used by the form to read the local known-fingerprint cache. */
export type LoadKnownFingerprint = (fingerprint: string) => Promise<KnownFingerprint | null>

/** Sanitizer used before attach / draft persist. */
export type SanitizeLogExtractFn = (raw: string) => Promise<string>

/** Persister for local feedback drafts (no upload). */
export type SaveFeedbackDraftFn = (input: SaveFeedbackDraftInput) => Promise<void>

/** Visible outcome after an explicit prepare/save attempt. */
export type DraftSaveFeedback = 'idle' | 'saving' | 'success' | 'error'

/** Visible outcome after an explicit send attempt (never silent upload). */
export type DraftSendFeedback =
  'idle' | 'sending' | 'sent' | 'skipped_offline' | 'skipped_not_allowed' | 'error'

/** How the sanitized attachment is currently represented in the form. */
export type AttachmentState = 'idle' | 'attaching' | 'attached' | 'error'

/** Why the last attach attempt failed (when `attachmentState` is `error`). */
export type AttachmentErrorReason = 'missing' | 'sanitize'

/** Explicit send path (prepare + gated upload); injectable for tests. */
export type SendFeedbackDraftFn = (draftId: string) => Promise<ReportUploadSendResult>

function clampFeatureText(value: string): string {
  if (value.length <= FEEDBACK_FEATURE_TEXT_MAX_LENGTH) {
    return value
  }
  return value.slice(0, FEEDBACK_FEATURE_TEXT_MAX_LENGTH)
}

/** Options for the local feedback form composable. */
export type UseFeedbackFormOptions = {
  /** Linked error fingerprint; when empty, known-status shows the “none” copy. */
  fingerprint?: MaybeRefOrGetter<string | null | undefined>
  /** Initial notes text. */
  initialNotes?: string
  /** Optional raw log extract from recovery / caller; sanitized before attach. */
  logExcerptRaw?: MaybeRefOrGetter<string | null | undefined>
  /** Open source for default kind (recovery → Bug; status-bar → last choice / Bug). */
  openSource?: MaybeRefOrGetter<FeedbackFormOpenSource | null | undefined>
  /** Explicit initial kind (Storybook / tests); otherwise resolved from open context. */
  initialKind?: FeedbackDraftKind | null
  /**
   * When `true`, skip the host read and use `knownStatusOverride` (including `null` → new).
   * Useful for Storybook and focused UI tests.
   */
  useKnownStatusOverride?: MaybeRefOrGetter<boolean>
  /** Cache status used when `useKnownStatusOverride` is true. */
  knownStatusOverride?: MaybeRefOrGetter<KnownFingerprintStatus | null | undefined>
  /** Optional loader override (defaults to the feature `api/` wrapper). */
  loadKnownFingerprint?: LoadKnownFingerprint
  /** Optional sanitizer override (defaults to the feature `api/` wrapper). */
  sanitizeLogExtract?: SanitizeLogExtractFn
  /** Optional draft saver override (defaults to the feature `api/` wrapper). */
  saveFeedbackDraft?: SaveFeedbackDraftFn
  /** Optional explicit send override (defaults to the feature `api/` wrapper). */
  sendFeedbackDraft?: SendFeedbackDraftFn
  /** Optional id factory for new drafts (defaults to `crypto.randomUUID`). */
  createDraftId?: () => string
  /**
   * Optional online override (tests / Storybook). When omitted, tracks `navigator.onLine`.
   * Send stays disabled while offline.
   */
  online?: MaybeRefOrGetter<boolean>
}

/**
 * Feedback form state: kind tabs, notes / feature fields, known-status, attach, explicit send.
 * Send persists locally then posts only when online with explicit host gating — no separate Save.
 * @param options - Fingerprint binding, excerpt, overrides, and injectable host wrappers.
 * @returns Reactive form state, attachment/send feedback, and actions.
 */
export function useFeedbackForm(options: UseFeedbackFormOptions = {}) {
  const openSource = computed(() => toValue(options.openSource) ?? null)

  const kind = ref<FeedbackDraftKind>(
    resolveDefaultFeedbackKind({
      initialKind: options.initialKind,
      source: toValue(options.openSource) ?? null,
      fingerprint: toValue(options.fingerprint)
    })
  )

  const notes = ref(clampFeedbackNotes(options.initialNotes ?? ''))
  const title = ref('')
  const description = ref('')

  const knownEntry = ref<KnownFingerprint | null>(null)
  const loadFailed = ref(false)
  const loadState = ref<'idle' | 'loading' | 'ready'>('idle')

  const attachedExcerpt = ref<string | null>(null)
  const attachmentState = ref<AttachmentState>('idle')
  const attachmentErrorReason = ref<AttachmentErrorReason | null>(null)
  const draftSaveFeedback = ref<DraftSaveFeedback>('idle')
  const draftSendFeedback = ref<DraftSendFeedback>('idle')
  const lastSavedDraftId = ref<string | null>(null)

  const load = options.loadKnownFingerprint ?? fetchKnownFingerprint
  const sanitize = options.sanitizeLogExtract ?? sanitizeAttachedLogExtract
  const persistDraft = options.saveFeedbackDraft ?? saveFeedbackDraft
  const sendDraft = options.sendFeedbackDraft ?? sendFeedbackDraft
  const createDraftId = options.createDraftId ?? (() => crypto.randomUUID())

  const fingerprint = computed(() => {
    const value = toValue(options.fingerprint)
    return value && value.length > 0 ? value : null
  })

  const logExcerptRaw = computed(() => {
    const value = toValue(options.logExcerptRaw)
    return value && value.length > 0 ? value : null
  })

  const usingOverride = computed(() => toValue(options.useKnownStatusOverride) === true)

  const overrideStatus = computed(() => {
    if (!usingOverride.value) {
      return undefined
    }
    return toValue(options.knownStatusOverride) ?? null
  })

  const knownDisplay = computed<KnownStatusDisplay>(() => {
    if (overrideStatus.value !== undefined) {
      return resolveKnownStatusDisplay(
        fingerprint.value ?? '__override__',
        overrideStatus.value,
        false
      )
    }
    return resolveKnownStatusDisplay(fingerprint.value, knownEntry.value?.status, loadFailed.value)
  })

  const knownStatusMessageKey = computed(() => knownStatusLabelKey(knownDisplay.value))

  /**
   * Optional GitHub/issue ref from the local cache row only (no live cloud read).
   * Empty when override mode is active or the row has no `remoteRef`.
   */
  const knownRemoteRef = computed(() => {
    if (usingOverride.value) {
      return null
    }
    const value = knownEntry.value?.remoteRef?.trim()
    return value && value.length > 0 ? value : null
  })

  const hasAttachment = computed(
    () => attachedExcerpt.value != null && attachedExcerpt.value.length > 0
  )

  const hasNotes = computed(() => notes.value.trim().length > 0)

  const hasRequiredFeatureFields = computed(
    () => title.value.trim().length > 0 && description.value.trim().length > 0
  )

  /** Required fields for the active kind are present. */
  const canPrepareSave = computed(() =>
    kind.value === 'bug' ? hasNotes.value && hasAttachment.value : hasRequiredFeatureFields.value
  )

  const onlineOverrideProvided = options.online !== undefined
  const browserOnline = ref(Boolean(navigator.onLine))

  function syncBrowserOnline(): void {
    browserOnline.value = Boolean(navigator.onLine)
  }

  onMounted(() => {
    if (onlineOverrideProvided) {
      return
    }
    window.addEventListener('online', syncBrowserOnline)
    window.addEventListener('offline', syncBrowserOnline)
  })

  onUnmounted(() => {
    if (onlineOverrideProvided) {
      return
    }
    window.removeEventListener('online', syncBrowserOnline)
    window.removeEventListener('offline', syncBrowserOnline)
  })

  /** Host appears online (override or `navigator.onLine`). */
  const isOnline = computed(() =>
    onlineOverrideProvided ? Boolean(toValue(options.online)) : browserOnline.value
  )

  /** Send is allowed when fields are ready and the host is online. */
  const canSend = computed(() => canPrepareSave.value && isOnline.value)

  /**
   * Reloads known-status from the **local** host cache only.
   * Call after catalog sync/apply so the UI picks up `known` / `in_progress` / `remoteRef`
   * without a live dashboard dependency. No-op when an override is active or fingerprint is missing.
   */
  async function refreshKnownStatus(): Promise<void> {
    if (usingOverride.value) {
      knownEntry.value = null
      loadFailed.value = false
      loadState.value = 'ready'
      return
    }

    const fp = fingerprint.value
    if (!fp) {
      knownEntry.value = null
      loadFailed.value = false
      loadState.value = 'ready'
      return
    }

    loadState.value = 'loading'
    loadFailed.value = false
    try {
      knownEntry.value = await load(fp)
      loadState.value = 'ready'
    } catch {
      knownEntry.value = null
      loadFailed.value = true
      loadState.value = 'ready'
    }
  }

  /**
   * Sanitizes the caller-supplied log extract and keeps it attached.
   * Fails when no raw extract is available — does not invent a placeholder payload.
   * @returns Sanitized excerpt when attach succeeds, otherwise `null`.
   */
  async function attachSanitizedLogExtract(): Promise<string | null> {
    const rawSource = logExcerptRaw.value
    if (!rawSource) {
      attachedExcerpt.value = null
      attachmentErrorReason.value = 'missing'
      attachmentState.value = 'error'
      return null
    }

    attachmentState.value = 'attaching'
    attachmentErrorReason.value = null
    try {
      const raw = buildLogExcerptPayload({
        fingerprint: fingerprint.value,
        notes: notes.value,
        rawExcerpt: rawSource
      })
      const sanitized = await sanitize(raw)
      attachedExcerpt.value = sanitized
      attachmentState.value = 'attached'
      return sanitized
    } catch {
      attachedExcerpt.value = null
      attachmentErrorReason.value = 'sanitize'
      attachmentState.value = 'error'
      return null
    }
  }

  /**
   * Caller must ensure required fields are present (`canPrepareSave`).
   * @returns New local draft id after SQLite persist
   */
  async function persistReadyDraft(): Promise<string> {
    const id = createDraftId()
    if (kind.value === 'bug') {
      await persistDraft({
        id,
        kind: 'bug',
        notes: notes.value,
        fingerprint: fingerprint.value,
        logExcerptJson: attachedExcerpt.value,
        status: 'ready'
      })
    } else {
      await persistDraft({
        id,
        kind: 'feature_request',
        notes: notes.value,
        fingerprint: null,
        logExcerptJson: null,
        status: 'ready',
        title: title.value.trim(),
        description: description.value.trim()
      })
    }
    lastSavedDraftId.value = id
    return id
  }

  /**
   * Explicit prepare/save: persist a local SQLite draft for the active kind.
   * Never uploads to the cloud; does not invent a log extract during save.
   * @returns Saved draft id when successful, otherwise `null`.
   */
  async function prepareAndSaveDraft(): Promise<string | null> {
    if (!canPrepareSave.value || draftSaveFeedback.value === 'saving') {
      return null
    }

    draftSaveFeedback.value = 'saving'
    draftSendFeedback.value = 'idle'

    try {
      const id = await persistReadyDraft()
      draftSaveFeedback.value = 'success'
      return id
    } catch {
      draftSaveFeedback.value = 'error'
      return null
    }
  }

  /**
   * Explicit send: persist a ready draft, prepare the upload contract, then gated POST.
   * @returns `sent` / `skipped` / `error`, or `null` when the form is not ready.
   */
  async function sendPreparedDraft(): Promise<'sent' | 'skipped' | 'error' | null> {
    if (!canSend.value || draftSendFeedback.value === 'sending') {
      return null
    }

    draftSendFeedback.value = 'sending'
    draftSaveFeedback.value = 'idle'

    let draftId: string
    try {
      draftId = await persistReadyDraft()
    } catch {
      draftSendFeedback.value = 'error'
      return 'error'
    }

    try {
      const result = await sendDraft(draftId)
      if (result.status === 'sent') {
        draftSendFeedback.value = 'sent'
        return 'sent'
      }
      draftSendFeedback.value =
        result.reason === 'offline' ? 'skipped_offline' : 'skipped_not_allowed'
      return 'skipped'
    } catch {
      draftSendFeedback.value = 'error'
      return 'error'
    }
  }

  function setNotes(value: string): void {
    notes.value = clampFeedbackNotes(value)
  }

  function setKind(next: FeedbackDraftKind): void {
    kind.value = next
    rememberFeedbackKindChoice(next, openSource.value ?? 'status-bar')
    draftSaveFeedback.value = 'idle'
    draftSendFeedback.value = 'idle'
  }

  function setTitle(value: string): void {
    title.value = clampFeatureText(value)
  }

  function setDescription(value: string): void {
    description.value = clampFeatureText(value)
  }

  watch(
    [fingerprint, usingOverride, overrideStatus],
    () => {
      void refreshKnownStatus()
    },
    { immediate: true }
  )

  watch(
    logExcerptRaw,
    (raw) => {
      if (raw) {
        void attachSanitizedLogExtract()
      }
    },
    { immediate: true }
  )

  return {
    kind,
    notes,
    notesMaxLength: FEEDBACK_NOTES_MAX_LENGTH,
    featureTextMaxLength: FEEDBACK_FEATURE_TEXT_MAX_LENGTH,
    title,
    description,
    fingerprint,
    openSource,
    knownEntry,
    knownDisplay,
    knownRemoteRef,
    knownStatusMessageKey,
    loadState,
    loadFailed,
    attachedExcerpt,
    attachmentState,
    attachmentErrorReason,
    hasAttachment,
    hasNotes,
    hasRequiredFeatureFields,
    canPrepareSave,
    canSend,
    isOnline,
    draftSaveFeedback,
    draftSendFeedback,
    lastSavedDraftId,
    refreshKnownStatus,
    attachSanitizedLogExtract,
    prepareAndSaveDraft,
    sendPreparedDraft,
    setKind,
    setNotes,
    setTitle,
    setDescription
  }
}
