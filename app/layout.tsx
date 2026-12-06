import type { Metadata, Viewport } from "next";

import "@fontsource-variable/albert-sans";
import "@fontsource/jetbrains-mono/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Deep Bug Swarm", template: "%s · Deep Bug Swarm" },
  description: "A swarm of agents reads your whole repository, proves each bug with a failing test, and fixes them one at a time. Runs on SharedNet.",
  // Research preview: the site is not listed until it is launched.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#040a15", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
