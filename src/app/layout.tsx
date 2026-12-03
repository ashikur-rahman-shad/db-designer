import type { Metadata } from "next";
import "./globals.css";
import { NoNativeContextMenu } from "@/components/atoms/NoNativeContextMenu";
import { THEME_BOOT_SCRIPT } from "@/lib/themeBoot";

export const metadata: Metadata = {
  title: "DB Designer",
  description: "Design database schemas as ERDs, import and export SQL and JSON.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The boot script sets the `dark` class before the first paint, so React must not complain about the html attributes.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <NoNativeContextMenu />
        {children}
      </body>
    </html>
  );
}
