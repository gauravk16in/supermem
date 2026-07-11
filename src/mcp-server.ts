// MCP transport shell. All Mode B logic lives in oracle.ts.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { getVibeCheck } from './oracle.js';

const server = new McpServer({ name: 'hypocrisy-alignment-oracle', version: '0.1.0' });

server.registerTool(
  'get_vibe_check',
  {
    description:
      "Predict whether a proposed change will be accepted by a repository's maintainers, based on their historical rejection patterns and stated constraints stored in Supermemory. Returns a strict JSON verdict with precedent citations.",
    inputSchema: {
      issue_url: z.string().url().describe('Public GitHub issue or PR URL the proposal targets.'),
      proposed_solution: z
        .string()
        .min(30)
        .max(8000)
        .describe('Plain-text description of the proposed change: approach, files touched, dependencies added, layer of implementation.'),
    },
  },
  async ({ issue_url, proposed_solution }) => {
    const verdict = await getVibeCheck(issue_url, proposed_solution);
    return { content: [{ type: 'text', text: JSON.stringify(verdict, null, 2) }] };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
