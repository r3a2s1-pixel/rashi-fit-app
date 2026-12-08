import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rash Fit App",
  description: "Personal Gym & VO2 Max Tracker",
  applicationName: "Rash Fit App",
  icons: {
    icon: "/icon.png?v=2",
    apple: "/apple-icon.png?v=2",
    shortcut: "/favicon.ico?v=2",
  },
  appleWebApp: {
    capable: true,
    title: "Rash Fit",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#020617",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-slate-950 text-white min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
