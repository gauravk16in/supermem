import type { RepositoryIssue } from './types.js';

export interface IssueAnalysis {
  requirements: string[];
  acceptanceCriteria: string[];
  maintainerConstraints: string[];
  requestedChanges: string[];
  mentionedFiles: string[];
  requestedAPIs: string[];
  avoid: string[];
  conversationSummary: string;
}

function uniqueLines(lines: string[] | string): string[] {
  const normalized = typeof lines === 'string'
    ? lines.split(/\r?\n/).map((line) => line.trim())
    : lines.map((line) => line.trim());
  return Array.from(new Set(normalized.filter((line) => line.length > 0)));
}

function extractListItems(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^(-|\*|\+|\d+\.)\s+/.test(line))
    .map((line) => line.replace(/^(-|\*|\+|\d+\.)\s+/, '').trim())
    .filter((item) => item.length > 0);
}

function extractSections(text: string, headings: RegExp[]): string[] {
  const lines = text.split(/\r?\n/);
  const sections: string[] = [];
  let capture = false;
  for (const line of lines) {
    if (capture && /^#{1,3}\s+/.test(line)) break;
    if (!capture && headings.some((re) => re.test(line))) {
      capture = true;
      continue;
    }
    if (capture) sections.push(line.trim());
  }
  return sections.filter((line) => line.length > 0);
}

function extractMentions(text: string): string[] {
  const mentions = new Set<string>();
  const fileMatch = text.match(/\b([\w\-./]+\.(?:ts|js|md|json|yaml|yml|css|scss|html|tsx|jsx))\b/g);
  if (fileMatch) fileMatch.forEach((item) => mentions.add(item));
  const moduleMatch = text.match(/\b(?:from|import|require)\s+['"]([^'"]+)['"]/g);
  if (moduleMatch) moduleMatch.forEach((item) => mentions.add(item));
  return Array.from(mentions);
}

function extractRequestedAPIs(text: string): string[] {
  const apis = new Set<string>();
  for (const match of text.matchAll(/\b(API|endpoint|method|function|route|query|mutation|schema|GraphQL|REST)\b/gi)) {
    apis.add(match[0]);
  }
  return Array.from(apis);
}

function extractAvoidItems(text: string): string[] {
  const results = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (/(avoid|do not|don't|no\s+|not\s+|without)/.test(lower)) {
      results.add(line.trim());
    }
  }
  return Array.from(results);
}

function summarizeConversation(issue: RepositoryIssue): string {
  const relevant = [issue.description, ...issue.comments.map((comment) => comment.body)].join('\n');
  const sentences = relevant
    .split(/(?<=[.?!])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
  return sentences.slice(0, 6).join(' ');
}

export function analyzeIssue(issue: RepositoryIssue): IssueAnalysis {
  const narrative = [issue.title, issue.description, ...issue.comments.map((comment) => comment.body)].join('\n\n');
  const requirements = extractListItems(issue.description).concat(extractSections(issue.description, [/^\s*requirements?/i, /^\s*objectives?/i]));
  const acceptanceCriteria = extractSections(issue.description, [/^\s*acceptance\s+criteria/i, /^\s*definition\s+of\s+done/i]);
  const maintainerConstraints = extractSections(issue.description, [/^\s*constraints?/i, /^\s*maintainer\s+constraints?/i, /^\s*requirements?/i]).filter((line) => /avoid|must|should|not|no\s+|keep|follow/i.test(line));
  const requestedChanges = extractSections(issue.description, [/^\s*implementation/i, /^\s*proposal/i, /^\s*suggested\s+changes/i, /^\s*requested\s+changes?/i]);
  const mentionedFiles = extractMentions(narrative);
  const requestedAPIs = extractRequestedAPIs(narrative);
  const avoid = extractAvoidItems(narrative);

  return {
    requirements: uniqueLines(requirements),
    acceptanceCriteria: uniqueLines(acceptanceCriteria),
    maintainerConstraints: uniqueLines(maintainerConstraints),
    requestedChanges: uniqueLines(requestedChanges),
    mentionedFiles,
    requestedAPIs,
    avoid,
    conversationSummary: summarizeConversation(issue),
  };
}
