import type { PlatformId } from '../core/model';

/** What URL analysis alone can tell us about a page. */
export interface UrlAnalysis {
  /** True when the URL matches a known question-page pattern. */
  isQuestionPage: boolean;
  /** Stable platform identifier for the question, when the URL contains one. */
  platformQuestionId: string | null;
  /** URL with volatile parts (tabs, query, hash) removed, used for de-duplication. */
  canonicalUrl: string;
}

/**
 * Static description of a supported platform. Phase 1 uses only URL-level
 * knowledge; DOM/API extraction lives in per-platform adapters (Phase 2+),
 * written only after the real pages have been inspected.
 */
export interface PlatformDefinition {
  id: Exclude<PlatformId, 'other'>;
  name: string;
  homepage: string;
  /** Exact hostnames (no wildcards) this platform is detected on. */
  hosts: readonly string[];
  /** How trustworthy the URL patterns below are. */
  urlPatternStatus: 'verified' | 'unverified';
  analyzeUrl(url: URL): UrlAnalysis;
}

/**
 * Contract for Phase 2+ DOM/API adapters (PRD §13.2). Each method returns
 * null / [] when the platform does not expose that information — an adapter
 * must never pretend to support data it cannot read.
 */
export interface PlatformAdapter {
  platformId: Exclude<PlatformId, 'other'>;
  detectQuestionPage(doc: Document, url: URL): boolean;
  extractQuestion(doc: Document, url: URL): Promise<ExtractedQuestion | null>;
  extractSubmission(doc: Document, url: URL): Promise<ExtractedSubmission | null>;
  extractAttempts(doc: Document, url: URL): Promise<ExtractedAttempt[]>;
}

export interface ExtractedQuestion {
  title: string;
  platformQuestionId: string | null;
  description: string | null;
  platformDifficulty: string | null;
  tags: string[];
  /** The platform's own grouping (HackerRank track, CodeChef category), if any. */
  category: string | null;
  /** True when the platform marks the question as premium/locked. */
  locked: boolean;
  /** Which public endpoint the data came from (shown to the user). */
  source: string;
}

export interface ExtractedSubmission {
  status: string;
  language: string | null;
  code: string | null;
  submittedAt: string | null;
}

export type ExtractedAttempt = ExtractedSubmission;
