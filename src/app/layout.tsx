import type { Metadata } from "next";
import "@/app/globals.css";

export const metadata: Metadata = {
  title: "Keychron KOL Performance Analytics",
  description: "KOL performance analytics dashboard for weekly, bi-weekly, and monthly reporting.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
