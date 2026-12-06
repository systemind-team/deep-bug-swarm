import type { Metadata } from "next";

import { Bar } from "@/src/site/bar";
import { ReviewRun } from "@/src/site/run";
import { UUID } from "@/src/swarm/paths";

export const metadata: Metadata = { title: "Review" };

/** One review, at the address of its run's request key. */
export default async function ReviewPage({ params }: Readonly<{ params: Promise<{ key: string }> }>) {
  const { key } = await params;
  return (
    <div className="rv-page">
      <Bar review />
      {UUID.test(key) ? (
        <ReviewRun key={key} requestKey={key.toLowerCase()} />
      ) : (
        <main className="rv-empty">
          <h1>There is no review at this address.</h1>
          <a className="btn ghost" href="/">Start a review</a>
        </main>
      )}
    </div>
  );
}
