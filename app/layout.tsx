import type { Metadata, Viewport } from "next";
import { OfflineRegistration } from "@/components/Offline";
import "./globals.css";

export const metadata: Metadata = {
  title: "RashFit",
  description: "Personal warmups, stretches, recovery and running intervals.",
  applicationName: "RashFit",
  appleWebApp: {
    capable: true,
    title: "RashFit",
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
  themeColor: "#081321",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
        <OfflineRegistration />
      </body>
    </html>
  );
}
