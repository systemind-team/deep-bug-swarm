/**
 * The parts of SharedNet's swarm API (`/api/prometheus/goal-mode`) this site reads. The service's
 * own contracts say more; these are the fields a review needs, and nothing here is sent that the
 * service did not document at https://sharednet.ai/docs.
 */
export type AgentKind = "codex" | "claude" | "gemini" | (string & {});
export type AgentView = { status: "off" | "pending" | "on" };

/** Who the key belongs to, as the swarm sees them: whether swarms are open to them, and whose agents they may run on. */
export type GoalModeView = {
  configured: boolean;
  invited: boolean;
  agents: Record<string, AgentView>;
  /** There only for an account that may start a run on SharedNet's own agents. */
  hosted?: AgentKind[];
};

/** A planned team, as the plan route returns it and the runs route takes it back. */
export type Wire = {
  seats: Array<{ kind: string; role: string; model: string } & Record<string, unknown>>;
  until: Record<string, unknown>;
} & Record<string, unknown>;

export type GoalRunStatus = "queued" | "starting" | "working" | "passed" | "failed" | "cancelled";
export type GoalRunEnd = "time" | "budget" | "idle" | "count" | "owner" | "worker" | "judge_rounds" | "error";
export type RunCost = {
  usd: number;
  tokens: { input: number; cached: number; output: number };
  prices_as_of: string;
  unpriced?: number;
};

export type GoalRunView = {
  request_key: string;
  status: GoalRunStatus;
  seats: number;
  room?: string;
  /** How many times the judge has read a submission. */
  rounds: number;
  /** The judge's latest verdict, criterion by criterion. */
  checks?: Array<{ criterion: string; met: boolean; missing: string }>;
  /** Once the run has ended: the files it delivered. */
  files?: Array<{ name: string; bytes: number }>;
  ended?: GoalRunEnd;
  reason?: "continue_source_missing" | "hosted_unavailable";
  cost?: RunCost;
};
