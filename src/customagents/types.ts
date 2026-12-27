export interface CustomAgentRecord {
  name: string;
  description: string;
  /** Tool names this custom agent may use. Custom agents are full main agents, so nothing is blocked. */
  tools: string[];
  /** Absolute path to the custom agent's system-prompt.md. */
  systemPromptPath: string;
  /** Seeded from the app's built-in set; the user still owns and can edit or delete it. */
  builtin?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CustomAgentView extends CustomAgentRecord {
  directory: string;
  systemPromptFile: string;
}
