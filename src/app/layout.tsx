import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "REG | MCC Retreat Operations",
  description: "Local retreat registration and operations workspace",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
