import { Geist_Mono } from "next/font/google";
import "./globals.css";

// Switzer (Fontshare) for text, loaded in <head>; Geist Mono for code.
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--f-mono" });

export const metadata = {
  title: { default: "Kazashi: proof of what software was real before Q-Day", template: "%s | Kazashi" },
  description:
    "Kazashi remembers what software was real before Q-Day: a post-quantum public log of software releases on QoreChain. Devices install only what is in it.",
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 16 16%22%3E%3Crect width=%2216%22 height=%2216%22 rx=%223%22 fill=%22%2308090b%22/%3E%3Cpath d=%22M0 12h4v4H0zM4 8h4v4H4zM8 12h4v4H8zM12 8h4v4h-4zM12 12h4v4h-4zM8 4h4v4H8zM0 4h4v4H0zM12 0h4v4h-4z%22 fill=%22%23ededf0%22/%3E%3C/svg%3E",
  },
};

export const viewport = { themeColor: "#08090b" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={mono.variable}>
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" crossOrigin="" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=switzer@300,400,500,600,700&display=swap" />
        <link rel="stylesheet" href="https://unpkg.com/@phosphor-icons/web@2.1.1/src/regular/style.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
