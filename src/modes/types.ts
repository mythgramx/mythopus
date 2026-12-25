/** A user-created mode: instructions plus the custom agent that should run with them. */
export interface ModeRecord {
  id: string;
  name: string;
  description: string;
  instructions: string;
  /** Name of the custom agent this mode activates. */
  agent: string;
  /** Tagged icon spec: "" | "lucide:<name>" | "svg:<markup>" | "img:<data url>". */
  icon: string;
  /** CSS colour applied to the icon; empty follows the theme (white on dark, black on light). */
  iconColor: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ModeView extends ModeRecord {
  /** False when the selected custom agent was deleted after the mode was created. */
  agentAvailable: boolean;
}
