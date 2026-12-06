import { costParts } from "@/src/review/cost";
import type { Finding } from "@/src/review/findings";

/**
 * What it costs to leave a bug unfixed, in the swarm's one sentence, with its figure set apart.
 * It is an estimate, and the line under it says where the figure came from.
 */
export function Cost({ cost }: Readonly<{ cost: NonNullable<Finding["cost"]> }>) {
  return (
    <div className="rv-cost">
      <span className="k">Left unfixed</span>
      <p>{costParts(cost.line).map((part, index) => (part.figure ? <b key={index}>{part.text}</b> : part.text))}</p>
      <small>An estimate.{cost.basis ? ` ${cost.basis}` : ""}</small>
    </div>
  );
}

/** The same sentence in a finding's row of the list. */
export function CostRow({ cost }: Readonly<{ cost: Finding["cost"] }>) {
  return cost ? <span className="cost">{costParts(cost.line).map((part, index) => (part.figure ? <em key={index}>{part.text}</em> : part.text))}</span> : null;
}
