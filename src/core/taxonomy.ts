/**
 * Built-in classification vocabulary (PRD §4.2–4.4).
 *
 * These lists drive suggestions in the UI. Records store plain strings, so a
 * user can always enter a custom subject, topic, language or difficulty label
 * without a schema change.
 */

export interface SubjectDefinition {
  id: string;
  name: string;
  topics: readonly string[];
}

export const SUBJECTS: readonly SubjectDefinition[] = [
  {
    id: 'dsa',
    name: 'Data Structures & Algorithms',
    topics: [
      'Arrays', 'Strings', 'Hash Maps', 'Hash Sets', 'Sorting', 'Searching', 'Binary Search',
      'Two Pointers', 'Sliding Window', 'Prefix Sum', 'Recursion', 'Backtracking', 'Linked Lists',
      'Stacks', 'Queues', 'Trees', 'Binary Trees', 'Binary Search Trees', 'Heaps', 'Graphs', 'BFS',
      'DFS', 'Dynamic Programming', 'Greedy Algorithms', 'Tries', 'Bit Manipulation',
      'Disjoint Set Union', 'Segment Trees', 'Fenwick Trees', 'Other',
    ],
  },
  {
    id: 'programming',
    name: 'Programming',
    topics: [
      'Python', 'C', 'C++', 'Java', 'JavaScript', 'TypeScript', 'Programming Fundamentals',
      'Object-Oriented Programming', 'Exception Handling', 'File Handling', 'Problem Solving',
    ],
  },
  {
    id: 'web',
    name: 'Web Development',
    topics: [
      'HTML', 'CSS', 'Responsive Design', 'JavaScript', 'DOM', 'Browser APIs', 'React', 'TypeScript',
      'Frontend Architecture', 'HTTP', 'APIs', 'Authentication',
    ],
  },
  {
    id: 'backend',
    name: 'Backend Development',
    topics: [
      'Python Backend', 'FastAPI', 'Django', 'Node.js', 'Express', 'REST APIs', 'Authentication',
      'Authorization', 'Server Architecture', 'Database Integration', 'Caching', 'Testing',
      'Deployment',
    ],
  },
  {
    id: 'dbms',
    name: 'DBMS',
    topics: [
      'SQL', 'Joins', 'Aggregations', 'Normalization', 'Indexing', 'Transactions', 'ACID',
      'Database Design', 'PostgreSQL', 'MySQL', 'MongoDB', 'Query Optimization',
    ],
  },
  {
    id: 'ai-ml',
    name: 'AI & Machine Learning',
    topics: [
      'Python for AI', 'NumPy', 'Pandas', 'Data Analysis', 'Statistics', 'Linear Algebra',
      'Machine Learning', 'Supervised Learning', 'Unsupervised Learning', 'Neural Networks',
      'Deep Learning', 'NLP', 'LLMs', 'Generative AI', 'Model Evaluation', 'Data Preprocessing',
    ],
  },
  {
    id: 'math',
    name: 'Mathematics',
    topics: [
      'Algebra', 'Discrete Mathematics', 'Probability', 'Statistics', 'Combinatorics',
      'Number Theory', 'Calculus', 'Linear Algebra',
    ],
  },
  {
    id: 'cp',
    name: 'Competitive Programming',
    topics: [
      'Contest Problems', 'Timed Challenges', 'Implementation', 'Mathematics', 'Greedy',
      'Graph Algorithms', 'Advanced DSA',
    ],
  },
  { id: 'other', name: 'Other', topics: [] },
];

export function subjectName(idOrName: string): string {
  return SUBJECTS.find((s) => s.id === idOrName)?.name ?? idOrName;
}

export function topicsForSubject(idOrName: string): readonly string[] {
  return SUBJECTS.find((s) => s.id === idOrName || s.name === idOrName)?.topics ?? [];
}

// ---------------------------------------------------------------------------
// Difficulty (PRD §4.3): the platform's own label is preserved separately.
// ---------------------------------------------------------------------------

export const NORMALIZED_DIFFICULTIES = ['easy', 'medium', 'hard', 'unknown', 'custom'] as const;
export type NormalizedDifficulty = (typeof NORMALIZED_DIFFICULTIES)[number];

export const DIFFICULTY_LABELS: Record<NormalizedDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  unknown: 'Unknown',
  custom: 'Custom',
};

/**
 * Maps a platform's difficulty label onto the normalized scale.
 * Only unambiguous words are mapped; numeric ratings (e.g. Codeforces 800–3500)
 * and star systems are left as `unknown` because any cut-off would be invented.
 */
export function normalizeDifficulty(label: string | null | undefined): NormalizedDifficulty {
  if (!label) return 'unknown';
  const v = label.trim().toLowerCase();
  if (v === '') return 'unknown';
  if (['easy', 'basic', 'beginner', 'school', 'cakewalk', 'simple'].includes(v)) return 'easy';
  if (['medium', 'intermediate', 'moderate'].includes(v)) return 'medium';
  if (['hard', 'difficult', 'advanced', 'expert', 'challenging'].includes(v)) return 'hard';
  if (v === 'unknown') return 'unknown';
  return 'custom';
}

// ---------------------------------------------------------------------------
// Submission status (PRD §14: submissions ≠ successful solutions).
// ---------------------------------------------------------------------------

export const SUBMISSION_STATUSES = [
  'accepted',
  'partially_accepted',
  'wrong_answer',
  'time_limit_exceeded',
  'memory_limit_exceeded',
  'runtime_error',
  'compilation_error',
  'attempted',
  'unknown',
] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const STATUS_LABELS: Record<SubmissionStatus, string> = {
  accepted: 'Accepted',
  partially_accepted: 'Partially accepted',
  wrong_answer: 'Wrong answer',
  time_limit_exceeded: 'Time limit exceeded',
  memory_limit_exceeded: 'Memory limit exceeded',
  runtime_error: 'Runtime error',
  compilation_error: 'Compilation error',
  attempted: 'Attempted (not solved)',
  unknown: 'Unknown',
};

// ---------------------------------------------------------------------------
// Programming languages and file extensions (used for GitHub file names).
// ---------------------------------------------------------------------------

export interface LanguageDefinition {
  id: string;
  name: string;
  extension: string;
}

export const LANGUAGES: readonly LanguageDefinition[] = [
  { id: 'python', name: 'Python', extension: 'py' },
  { id: 'cpp', name: 'C++', extension: 'cpp' },
  { id: 'c', name: 'C', extension: 'c' },
  { id: 'java', name: 'Java', extension: 'java' },
  { id: 'javascript', name: 'JavaScript', extension: 'js' },
  { id: 'typescript', name: 'TypeScript', extension: 'ts' },
  { id: 'sql', name: 'SQL', extension: 'sql' },
  { id: 'html', name: 'HTML', extension: 'html' },
  { id: 'css', name: 'CSS', extension: 'css' },
  { id: 'go', name: 'Go', extension: 'go' },
  { id: 'rust', name: 'Rust', extension: 'rs' },
  { id: 'kotlin', name: 'Kotlin', extension: 'kt' },
  { id: 'csharp', name: 'C#', extension: 'cs' },
  { id: 'other', name: 'Other', extension: 'txt' },
];

export function languageById(id: string): LanguageDefinition | undefined {
  return LANGUAGES.find((l) => l.id === id);
}

export function languageName(id: string): string {
  return languageById(id)?.name ?? id;
}

export function languageExtension(id: string): string {
  return languageById(id)?.extension ?? 'txt';
}

// ---------------------------------------------------------------------------
// Revision status (PRD §10 feature 4).
// ---------------------------------------------------------------------------

export const REVISION_STATUSES = ['none', 'needs_revision', 'learning', 'understood', 'mastered'] as const;
export type RevisionStatus = (typeof REVISION_STATUSES)[number];

export const REVISION_LABELS: Record<RevisionStatus, string> = {
  none: 'Not set',
  needs_revision: 'Needs revision',
  learning: 'Learning',
  understood: 'Understood',
  mastered: 'Mastered',
};

/**
 * Maps a platform's or editor's language name onto a built-in language id.
 * Examples: "python3", "PyPy 3.10", "GNU G++17 7.3.0", "Kotlin 2.2",
 * "PYTH 3", "java8", "cpp14", "MS C++ 2017", "mysql". Returns null when the
 * name is not recognised (the caller keeps the raw name or asks the user).
 */
export function guessLanguage(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (v === '') return null;
  const rules: Array<[RegExp, string]> = [
    [/^(python|python2|python3|pyth|pypy|py\b|pypy3)|python|pypy|pyth\s*3/, 'python'],
    [/^(cpp|c\+\+)|g\+\+|clang\+\+|c\+\+|^cpp\d*$|ms c\+\+/, 'cpp'],
    [/^(c#|csharp|cs2?)\b|c#|\.net|mono c#|csharp/, 'csharp'],
    [/^typescript$|^ts\b|typescript/, 'typescript'],
    [/^(javascript|js|nodejs|node\.js|node)\b|javascript|node\.?js|v8/, 'javascript'],
    [/^java\d*$|^java\b|java \d|openjdk/, 'java'],
    [/^kotlin|kotlin/, 'kotlin'],
    [/^(go|golang)\b|golang|^go \d/, 'go'],
    [/^rust|rust/, 'rust'],
    [/^(sql|mysql|mssql|oracle|postgresql|postgres|sqlite|pgsql|tsql)\b|mysql|postgres|ms sql|oracle sql/, 'sql'],
    [/^html/, 'html'],
    [/^css/, 'css'],
    [/^(c|gnu c\d*|gcc|c\d\d|clang)$|^gnu c\d|^gnu c$|^c \(|^c11|^c99/, 'c'],
  ];
  for (const [re, id] of rules) if (re.test(v)) return id;
  return null;
}
