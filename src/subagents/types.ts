export interface SubAgentRecord {
  name: string;
  description: string;
  /** Tool names this sub-agent may use. */
  tools: string[];
  /** Absolute path to the sub-agent's system-prompt.md. */
  systemPromptPath: string;
  /** Seeded from the app's built-in set; the user still owns and can edit or delete it. */
  builtin?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SubAgentView extends SubAgentRecord {
  directory: string;
  systemPromptFile: string;
}

export interface SubAgentCallInput {
  agent: string;
  task: string;
  send_my_context?: boolean;
}

export interface SubAgentCallResult {
  runId: string;
  agent: string;
  status: "done" | "error" | "started";
  output: string;
  outputPath?: string | null;
}

export interface SubAgentRuntime {
  call(input: { agents: SubAgentCallInput[]; wait_for_output: boolean; toolCallId?: string }): Promise<SubAgentCallResult[]>;
}
