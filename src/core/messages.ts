/**
 * Messages between content scripts, the popup, the dashboard and the
 * background worker. Every message crossing a context boundary is validated
 * with these schemas; anything else is ignored.
 */
import { z } from 'zod';
import { PlatformIdSchema } from './model';

const text = (max: number) => z.string().max(max);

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
  z.object({ type: z.literal('capture.page'), capture: PageCaptureSchema }),
  z.object({ type: z.literal('open.question'), questionId: z.string().min(1).max(64) }),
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
}

export interface PageStatus {
  saved: { id: string; title: string } | null;
}
