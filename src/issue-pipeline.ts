import { writeFileSync } from 'node:fs';
import { addMemory, safeTag } from './supermemory.js';
import { fetchRepositoryGuidelines, loadRepositoryGuidelines } from './repository-guidelines.js';
import { fetchGitHubIssue } from './github-issue.js';
import { analyzeIssue } from './issue-analysis.js';
import { renderAgentInstructions } from './agent-instructions.js';
import type { RepositoryGuidelines, RepositoryIssue } from './types.js';

export async function prepareIssue(repo: string, issueId: number): Promise<{ storedInSupermemory: boolean }> {
  let loadedGuidelines: RepositoryGuidelines | null = null;
  try {
    loadedGuidelines = await loadRepositoryGuidelines(repo);
  } catch (err) {
    console.warn(`Warning: Failed loading repository guidelines from Supermemory: ${(err as Error).message}`);
  }

  let guidelines: RepositoryGuidelines;
  if (loadedGuidelines) {
    guidelines = loadedGuidelines;
  } else {
    try {
      guidelines = await fetchRepositoryGuidelines(repo);
    } catch (err) {
      throw new Error(`Failed fetching repository guidelines: ${(err as Error).message}`);
    }
  }

  let issue: RepositoryIssue;
  try {
    issue = await fetchGitHubIssue(repo, issueId);
  } catch (err) {
    throw new Error(`Failed fetching GitHub issue: ${(err as Error).message}`);
  }

  const analysis = analyzeIssue(issue);
  const issueJsonPath = `issue_${issueId}.json`;
  const instructionPath = 'agent_instruct.md';

  const issueJson = {
    repository: repo,
    issueId,
    title: issue.title,
    description: issue.description,
    labels: issue.labels,
    requirements: analysis.requirements,
    acceptanceCriteria: analysis.acceptanceCriteria,
    maintainerConstraints: analysis.maintainerConstraints,
    mentionedFiles: analysis.mentionedFiles,
    requestedChanges: analysis.requestedChanges,
    avoid: analysis.avoid,
    conversationSummary: analysis.conversationSummary,
  };

  writeFileSync(issueJsonPath, JSON.stringify(issueJson, null, 2), 'utf8');
  writeFileSync(instructionPath, renderAgentInstructions(repo, guidelines, issue, analysis), 'utf8');

  const issueContainer = `${safeTag('repo', repo)}_prepared_issues`;
  let storedInSupermemory = false;
  try {
    await addMemory(issueContainer, JSON.stringify(issueJson, null, 2), {
      source: 'prepare_issue',
      repository: repo,
      issueId: String(issueId),
    }, `issue_${repo.replace(/[^a-z0-9]+/gi, '_')}_${issueId}`);
    storedInSupermemory = true;
  } catch (err) {
    console.warn(`Warning: Failed storing prepared issue in Supermemory for ${repo}#${issueId}: ${(err as Error).message}`);
  }

  return { storedInSupermemory };
}
