/** Source lines around a defect, numbered, with the defect's own line marked. */
export function Source({ start, lines, hit }: Readonly<{ start: number; lines: readonly string[]; hit: number }>) {
  return (
    <div className="src">
      {lines.map((line, index) => (
        <div key={index} className={start + index === hit ? "hit" : undefined}><span>{start + index}</span><span>{line}</span></div>
      ))}
    </div>
  );
}

/** A unified diff, line by line: what was added, what was removed, and everything else as it is. */
export function Diff({ text }: Readonly<{ text: string }>) {
  return (
    <div className="src">
      {text.split("\n").map((line, index) => {
        const added = line.startsWith("+") && !line.startsWith("+++");
        const removed = line.startsWith("-") && !line.startsWith("---");
        return <div key={index} className={added ? "add" : removed ? "del" : undefined}><span>{added ? "+" : removed ? "-" : ""}</span><span>{added || removed ? line.slice(1) : line}</span></div>;
      })}
    </div>
  );
}

/** A proof's command and the part of its failing output that shows the bug. */
export function Proof({ command, output }: Readonly<{ command: string; output: string }>) {
  return (
    <div className="src">
      <span className="term">$ {command}</span>
      {output.split("\n").map((line, index) => <span key={index} className="term"><span className={index === 0 ? "bad" : undefined}>{line}</span></span>)}
    </div>
  );
}
