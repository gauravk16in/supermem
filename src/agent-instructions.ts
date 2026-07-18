import type { RepositoryGuidelines, RepositoryIssue } from './types.js';
import type { IssueAnalysis } from './issue-analysis.js';

export function renderAgentInstructions(
  repository: string,
  guidelines: RepositoryGuidelines,
  issue: RepositoryIssue,
  analysis: IssueAnalysis,
): string {
  const guidelineSummary = [
    ...(guidelines.contributionRules.length ? ['Contribution rules:'].concat(guidelines.contributionRules) : []),
    ...(guidelines.codingConventions.length ? ['Coding conventions:'].concat(guidelines.codingConventions) : []),
    ...(guidelines.testingRequirements.length ? ['Testing requirements:'].concat(guidelines.testingRequirements) : []),
    ...(guidelines.doNotRules.length ? ['Do not:'].concat(guidelines.doNotRules) : []),
    ...(guidelines.maintainerInstructions.length ? ['Maintainer instructions:'].concat(guidelines.maintainerInstructions) : []),
  ].join('\n');

  return `# Repository

${repository}

# Repository Guidelines

${guidelineSummary || 'No repository guideline text was found.'}

# Issue Summary

Title: ${issue.title}

Description:
${issue.description || 'No description provided.'}

Labels: ${issue.labels.join(', ') || 'none'}
Assignees: ${issue.assignees.join(', ') || 'none'}
Milestone: ${issue.milestone || 'none'}

# Requirements

${analysis.requirements.length ? analysis.requirements.map((item: string) => `- ${item}`).join('\n') : 'None explicitly identified.'}

# Acceptance Criteria

${analysis.acceptanceCriteria.length ? analysis.acceptanceCriteria.map((item: string) => `- ${item}`).join('\n') : 'None explicitly identified.'}

# Maintainer Constraints

${analysis.maintainerConstraints.length ? analysis.maintainerConstraints.map((item: string) => `- ${item}`).join('\n') : 'None explicitly identified.'}

# Files Likely To Modify

${analysis.mentionedFiles.length ? analysis.mentionedFiles.map((item: string) => `- ${item}`).join('\n') : 'None explicitly identified.'}

# Things To Avoid

${analysis.avoid.length ? analysis.avoid.map((item: string) => `- ${item}`).join('\n') : 'None explicitly identified.'}

# Suggested Implementation

- Keep changes localized.
- Respect maintainer comments.
- Do not modify unrelated files.
- Do not add dependencies unless explicitly requested.
- Stay within repository conventions.

Areas of likely focus:
${analysis.requestedChanges.length ? analysis.requestedChanges.map((change: string) => `- ${change}`).join('\n') : '- Review the issue description and maintainer comments for an implementation direction.'}

# Conversation Summary

${analysis.conversationSummary || 'No conversation summary could be extracted.'}
`;
}
