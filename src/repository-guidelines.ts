import { ghHeaders } from './normalizer.js';
import { safeTag, addMemory, getAll } from './supermemory.js';
import type { RepositoryGuidelines, RepositoryGuidelineFile } from './types.js';

const GUIDELINE_CANDIDATES = [
  'CONTRIBUTING.md',
  'CONTRIBUTING',
  'docs/contributing.md',
  'docs/development.md',
  'implementation.md',
  'CODE_OF_CONDUCT.md',
  '.github/ISSUE_TEMPLATE',
  '.github/pull_request_template.md',
  '.github/PULL_REQUEST_TEMPLATE.md',
];

function normalizeRepo(repo: string): string {
  return repo.toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

function extractLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function extractSection(text: string, headings: RegExp[]): string[] {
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

function extractRules(text: string): string[] {
  const lines = extractLines(text);
  return lines.filter((line) => /^(-|\*|\+|\d+\.)\s+/u.test(line) || /\b(do not|don't|avoid|must not|mustn't|should not|shouldn't|keep|no\s+.*|no.*\s+please)\b/i.test(line));
}

function extractTemplates(text: string, path: string): string[] {
  if (!/issue_template|pull_request_template|contributing|development|code_of_conduct/i.test(path)) {
    return [];
  }
  return extractLines(text).slice(0, 60);
}

function parseRepositoryGuidelines(repo: string, files: RepositoryGuidelineFile[]): RepositoryGuidelines {
  const contributionRules: string[] = [];
  const codingConventions: string[] = [];
  const testingRequirements: string[] = [];
  const prRequirements: string[] = [];
  const branchNaming: string[] = [];
  const commitConventions: string[] = [];
  const maintainerInstructions: string[] = [];
  const doNotRules: string[] = [];
  const architecturalConstraints: string[] = [];
  const issueTemplates: string[] = [];
  const prTemplates: string[] = [];

  for (const file of files) {
    const text = file.content;
    const lower = text.toLowerCase();
    if (/contributing/.test(file.path)) {
      contributionRules.push(...extractRules(text));
      prRequirements.push(...extractSection(text, [/^#.*pull request/i, /^##.*pull request/i, /^###.*pull request/i]));
      testingRequirements.push(...extractSection(text, [/^#.*test/i, /^##.*test/i, /^###.*test/i]));
      branchNaming.push(...extractSection(text, [/^#.*branch/i, /^##.*branch/i, /^###.*branch/i]));
      commitConventions.push(...extractSection(text, [/^#.*commit/i, /^##.*commit/i, /^###.*commit/i]));
      doNotRules.push(...extractRules(text));
    }
    if (/development/.test(file.path)) {
      architecturalConstraints.push(...extractRules(text));
      testingRequirements.push(...extractSection(text, [/^#.*test/i, /^##.*test/i, /^###.*test/i]));
    }
    if (/code_of_conduct/.test(file.path)) {
      maintainerInstructions.push(...extractRules(text));
    }
    if (/issue_template/i.test(file.path)) {
      issueTemplates.push(...extractTemplates(text, file.path));
    }
    if (/pull_request_template/i.test(file.path)) {
      prTemplates.push(...extractTemplates(text, file.path));
    }
    if (/implementation/.test(file.path)) {
      architecturalConstraints.push(...extractRules(text));
      contributionRules.push(...extractRules(text));
    }
  }

  return {
    repository: repo,
    files,
    contributionRules: [...new Set(contributionRules)],
    codingConventions: [...new Set(codingConventions)],
    testingRequirements: [...new Set(testingRequirements)],
    prRequirements: [...new Set(prRequirements)],
    branchNaming: [...new Set(branchNaming)],
    commitConventions: [...new Set(commitConventions)],
    maintainerInstructions: [...new Set(maintainerInstructions)],
    doNotRules: [...new Set(doNotRules)],
    architecturalConstraints: [...new Set(architecturalConstraints)],
    issueTemplates: [...new Set(issueTemplates)],
    prTemplates: [...new Set(prTemplates)],
  };
}

async function getRawFile(repo: string, path: string): Promise<string | null> {
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${repo}/HEAD/${path}`, { headers: ghHeaders() });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export async function fetchRepositoryGuidelines(repo: string): Promise<RepositoryGuidelines> {
  const files: RepositoryGuidelineFile[] = [];
  for (const candidate of GUIDELINE_CANDIDATES) {
    const content = await getRawFile(repo, candidate);
    if (content) {
      files.push({ path: candidate, content });
    }
  }

  const repoGuidelines = parseRepositoryGuidelines(repo, files);
  if (files.length > 0) {
    const raw = JSON.stringify(repoGuidelines, null, 2);
    const container = `${safeTag('repo', repo)}_repository_guidelines`;
    const customId = `${normalizeRepo(repo)}_guidelines`;
    try {
      await addMemory(container, raw, { source: 'repository_guidelines', repository: repo }, customId);
    } catch (err) {
      console.warn(`Warning: Failed storing repository guidelines in Supermemory for ${repo}: ${(err as Error).message}`);
    }
  }
  return repoGuidelines;
}

export async function loadRepositoryGuidelines(repo: string): Promise<RepositoryGuidelines | null> {
  const container = `${safeTag('repo', repo)}_repository_guidelines`;
  let memories;
  try {
    memories = await getAll(container);
  } catch (err) {
    console.warn(`Warning: Supermemory unavailable when loading repository guidelines for ${repo}: ${(err as Error).message}`);
    return null;
  }
  const found = memories.find((m) => m.metadata?.source === 'repository_guidelines');
  if (!found) return null;
  try {
    return JSON.parse(found.content) as RepositoryGuidelines;
  } catch (err) {
    console.warn(`Warning: Could not parse stored guidelines for ${repo}: ${(err as Error).message}`);
    return null;
  }
}
