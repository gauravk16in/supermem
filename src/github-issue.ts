import { gh } from './normalizer.js';
import type { RepositoryIssue, IssueCommentData } from './types.js';

type GitHubIssue = {
  title?: string;
  body?: string;
  html_url?: string;
  created_at?: string;
  state?: string;
  labels?: Array<{ name?: string } | string>;
  assignees?: Array<{ login?: string }>;
  milestone?: { title?: string } | null;
};

type GitHubComment = {
  id: number;
  body?: string;
  created_at: string;
  user?: { login?: string } | null;
};

export async function fetchGitHubIssue(repo: string, issueId: number): Promise<RepositoryIssue> {
  try {
    const issue = await gh<GitHubIssue>(`/repos/${repo}/issues/${issueId}`);
    const comments = await gh<GitHubComment[]>(`/repos/${repo}/issues/${issueId}/comments?per_page=100`);

    const labels = (issue.labels ?? [])
      .map((label) => (typeof label === 'string' ? label : label.name ?? ''))
      .filter((label): label is string => Boolean(label));

    const assignees = (issue.assignees ?? [])
      .map((assignee) => assignee.login)
      .filter((login): login is string => Boolean(login));

    const owner = repo.split('/')[0];
    const maintainerAuthors = new Set<string>([owner, ...assignees]);

    const commentData: IssueCommentData[] = (comments ?? []).map((comment) => {
      const author = comment.user?.login ?? 'unknown';
      return {
        id: comment.id,
        author,
        body: (comment.body ?? '').trim(),
        createdAt: comment.created_at,
        isMaintainer: maintainerAuthors.has(author),
      };
    });

    return {
      repository: repo,
      issueId,
      title: issue.title ?? '',
      description: issue.body ?? '',
      labels,
      assignees,
      milestone: issue.milestone?.title ?? '',
      url: issue.html_url ?? `https://github.com/${repo}/issues/${issueId}`,
      createdAt: issue.created_at ?? '',
      state: issue.state ?? '',
      comments: commentData,
      maintainerReplies: commentData.filter((comment) => comment.isMaintainer),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('404')) {
      throw new Error(`GitHub repository or issue not found: ${repo}#${issueId}`);
    }
    throw new Error(`GitHub fetch failed for ${repo}#${issueId}: ${message}`);
  }
}
