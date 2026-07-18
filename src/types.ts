export interface Event {
  timestamp: string; // ISO 8601
  source: 'github' | 'json';
  content: string;
  link: string;
  author: string;
}

export interface RejectionRecord {
  timestamp: string;
  issueRef: string;
  rejectedApproach: string;
  statedReason: string;
  constraintTags: string[]; // fixed vocabulary only
  link: string;
  author: string;          // commenter login (c.user?.login ?? 'unknown')
}

export interface Topic {
  label: string;
  statements: Event[]; // sorted by timestamp asc
}

export interface Pair {
  topic: string;
  earlier: Event;
  later: Event;
  timeline: Event[]; // middle statements, rendered but never judged
}

export type Engine = 'llm' | 'heuristic_fallback';

export interface AuditVerdict {
  mode: 'audit';
  verdict: 'contradiction' | 'partial' | 'aligned';
  confidence: number; // 0-1
  quip: string; // <=120 chars
  engine: Engine;
}

export interface ReasoningPoint {
  point: string;
  precedent_link?: string;
}

export interface AlignmentVerdict {
  mode: 'alignment';
  alignment_score: number; // 0-1
  predicted_verdict: 'likely_accepted' | 'needs_rework' | 'likely_rejected';
  reasoning: ReasoningPoint[]; // <=4
  alternative_suggestion: string;
  evidence_count: number;
  engine: Engine;
}

export type Verdict = AuditVerdict | AlignmentVerdict;

export interface AuditInput {
  mode: 'audit';
  pair: Pair;
}

export interface AlignmentInput {
  mode: 'alignment';
  repo: string;
  issueUrl: string;
  issueText: string;
  proposal: string;
  precedents: RejectionRecord[];
  opinions: Event[];
  prescreen: { matchedTags: string[]; matchedRejections: RejectionRecord[]; summary: string };
}

export type JudgeInput = AuditInput | AlignmentInput;

export interface AuditReport {
  username: string;
  generatedAt: string;
  hypocrisyScore: number; // contradictions / judged topics
  topicsJudged: number;
  cards: { pair: Pair; verdict: AuditVerdict }[];
}

export interface IssueCommentData {
  id: number;
  author: string;
  body: string;
  createdAt: string;
  isMaintainer: boolean;
}

export interface RepositoryIssue {
  repository: string;
  issueId: number;
  title: string;
  description: string;
  labels: string[];
  assignees: string[];
  milestone: string;
  url: string;
  createdAt: string;
  state: string;
  comments: IssueCommentData[];
  maintainerReplies: IssueCommentData[];
}

export interface RepositoryGuidelineFile {
  path: string;
  content: string;
}

export interface RepositoryGuidelines {
  repository: string;
  files: RepositoryGuidelineFile[];
  contributionRules: string[];
  codingConventions: string[];
  testingRequirements: string[];
  prRequirements: string[];
  branchNaming: string[];
  commitConventions: string[];
  maintainerInstructions: string[];
  doNotRules: string[];
  architecturalConstraints: string[];
  issueTemplates: string[];
  prTemplates: string[];
}
