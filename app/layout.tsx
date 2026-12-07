import type { Metadata, Viewport } from "next";

import { THEME_SCRIPT } from "@/src/site/theme";

import "@fontsource-variable/albert-sans";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/libre-baskerville/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Deep Bug Swarm", template: "%s · Deep Bug Swarm" },
  description: "A swarm of agents reads your whole repository, proves each bug with a failing test, and fixes them one at a time. Runs on SharedNet.",
  // Research preview: the site is not listed until it is launched.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f7fa" }, { media: "(prefers-color-scheme: dark)", color: "#040a15" }], colorScheme: "light dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The theme is set on <html> before the first paint, so the attribute differs from what the server sent.
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
