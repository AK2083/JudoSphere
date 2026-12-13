import { DEFAULT_LOG_LEVEL, type LogLevel, resolveLogLevelFromEnv } from '@shared/config'

import { ConsoleSink } from './consoleSink'
import { resolveIsHostUi } from './hostUi'
import { Logger } from './Logger'
import { TauriSink } from './tauriSink'
import type { LogSink } from './types'

/** Options for {@link createDefaultLogger}. */
export type CreateDefaultLoggerOptions = {
  /** Override sink selection (tests). */
  sink?: LogSink
  /** Override client gate (tests). */
  minLevel?: LogLevel
  /** Override host detection (tests). */
  isHostUi?: boolean
  /** Override env reader for the min level (tests only — UI does not read `LOG_*`). */
  readEnv?: (key: string) => string | undefined
}

/**
 * Builds a logger with host-aware sink.
 *
 * Client min level defaults from `config/logging.json` (`DEFAULT_LOG_LEVEL`).
 * Host durable log level stays Rust/`LOG_LEVEL` via `build.rs` — not Vite `envPrefix`.
 *
 * @param options - Optional overrides for tests.
 * @returns Configured {@link Logger}.
 */
export function createDefaultLogger(options: CreateDefaultLoggerOptions = {}): Logger {
  const isHostUi = resolveIsHostUi(options.isHostUi)
  const sink = options.sink ?? (isHostUi ? new TauriSink() : new ConsoleSink())
  const minLevel =
    options.minLevel ??
    (options.readEnv ? resolveLogLevelFromEnv(options.readEnv) : DEFAULT_LOG_LEVEL)
  return new Logger(sink, minLevel)
}

/** Shared app logger — swap sink/level via {@link Logger.setSink} / {@link Logger.setMinLevel}. */
export const logger = createDefaultLogger()
