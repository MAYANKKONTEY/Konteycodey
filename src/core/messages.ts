/**
 * Messages between content scripts, the popup, the dashboard and the
 * background worker. Every message crossing a context boundary is validated
 * with these schemas; anything else is ignored.
 */
import { z } from 'zod';
import { PlatformIdSchema } from './model';
import { MAX_HIDE_WORD_LENGTH, MAX_HIDE_WORDS, SAMPLE_SCENARIOS } from './page-sample';

const text = (max: number) => z.string().max(max);
const isoTime = z.iso.datetime({ offset: false });

export const HeartbeatSchema = z.object({
  id: z.string().min(1).max(64),
  pageKey: z.string().min(1).max(2000),
  platformId: PlatformIdSchema,
  url: text(2000).nullable(),
  title: text(500).nullable(),
  startedAt: z.iso.datetime({ offset: false }),
  activeSeconds: z.number().int().min(0).max(7 * 24 * 3600),
  elapsedSeconds: z.number().int().min(0).max(7 * 24 * 3600),
  ended: z.boolean(),
  trigger: z.enum(['auto', 'manual']),
});
export type Heartbeat = z.infer<typeof HeartbeatSchema>;

export const PageCaptureSchema = z.object({
  url: text(2000).nullable(),
  title: text(500).nullable(),
  /** Code read from the page's editor, if the user asked for it. 1 MB cap. */
  code: text(1_000_000).nullable(),
  language: text(100).nullable(),
  editor: text(40).nullable(),
});
export type PageCapture = z.infer<typeof PageCaptureSchema>;

/** Content script → background. */
export const ContentMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('session.heartbeat'), session: HeartbeatSchema }),
  z.object({ type: z.literal('page.status'), pageKey: z.string().min(1).max(2000) }),
  /** Review: open the capture form (with any verified results attached). */
  z.object({ type: z.literal('capture.page'), capture: PageCaptureSchema, startedAt: isoTime.nullable().optional() }),
  /** Save without the form; `auto` = automatic mode after an accepted result. */
  z.object({ type: z.literal('capture.save'), capture: PageCaptureSchema, startedAt: isoTime.nullable(), auto: z.boolean() }),
  z.object({ type: z.literal('open.question'), questionId: z.string().min(1).max(64) }),
  /** What the card shows: title, platform, difficulty, subject, saved state. */
  z.object({ type: z.literal('page.info'), tabTitle: text(500).nullable() }),
  /** Ask the platform's public data for results since the page was opened. */
  z.object({ type: z.literal('submission.check'), startedAt: isoTime }),
]);
export type ContentMessage = z.infer<typeof ContentMessageSchema>;

/** Extension pages (popup, dashboard) → background. */
export const ExtensionMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sync.run'), reason: z.enum(['manual', 'change']), force: z.boolean().optional() }),
  z.object({ type: z.literal('contributions.refresh') }),
]);
export type ExtensionMessage = z.infer<typeof ExtensionMessageSchema>;

/** Popup → content script in the active tab. */
export const TabMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('tracker.get') }),
  z.object({ type: z.literal('tracker.start') }),
  z.object({ type: z.literal('tracker.stop') }),
  z.object({ type: z.literal('capture.request') }),
  /** Build a cleaned page sample (src/core/page-sample.ts) for the user to download. */
  z.object({
    type: z.literal('sample.build'),
    scenario: z.enum(SAMPLE_SCENARIOS),
    hideWords: z.array(z.string().max(MAX_HIDE_WORD_LENGTH)).max(MAX_HIDE_WORDS),
  }),
]);
export type TabMessage = z.infer<typeof TabMessageSchema>;

export interface TrackerStatus {
  tracking: boolean;
  trigger: 'auto' | 'manual' | null;
  activeSeconds: number;
  elapsedSeconds: number;
  isActive: boolean;
  pausedReason: string | null;
  /** Why tracking is not running (assessment page, disabled, not a question page). */
  blockedReason: string | null;
  isQuestionPage: boolean;
  /** What the card knows about the page (null until loaded or off-platform). */
  page?: { title: string | null; platform: string; difficulty: string | null; subject: string | null } | null;
  /** Latest result verified on the platform since the page was opened. */
  result?: { status: string; verdict: string; language: string | null; runtimeMs: number | null } | null;
  judging?: boolean;
  /** Why results are not detected here, if they are not. */
  detectionNote?: string | null;
  captureMode?: 'manual' | 'automatic';
  saved?: { id: string; title: string } | null;
}

export interface PageStatus {
  saved: { id: string; title: string } | null;
}
