import { Funnel_Display, Funnel_Sans, Geist_Mono } from "next/font/google";
import "./globals.css";

const display = Funnel_Display({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--f-display" });
const sans = Funnel_Sans({ subsets: ["latin"], weight: ["400", "500"], variable: "--f-sans" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--f-mono" });

export const metadata = {
  title: { default: "Kazashi: proof of what software was real before Q-Day", template: "%s | Kazashi" },
  description:
    "Kazashi is a post-quantum public log of software releases on QoreChain. Vendors sign releases with ML-DSA-87, devices install only what everyone can see in the log, and a Q-Day switch tells every device when classical signatures stop counting.",
  icons: {
    icon:
      "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22%3E%3Crect width=%2224%22 height=%2224%22 rx=%226%22 fill=%22%2306070A%22/%3E%3Cg fill=%22%23E9EAF0%22%3E%3Ccircle cx=%226%22 cy=%226%22 r=%221.6%22/%3E%3Ccircle cx=%2212%22 cy=%226%22 r=%221.6%22/%3E%3Ccircle cx=%226%22 cy=%2212%22 r=%221.6%22/%3E%3Ccircle cx=%2218%22 cy=%2212%22 r=%221.6%22/%3E%3Ccircle cx=%226%22 cy=%2218%22 r=%221.6%22/%3E%3Ccircle cx=%2212%22 cy=%2218%22 r=%221.6%22/%3E%3C/g%3E%3Cpath d=%22M12 12L18 6M12 12L18 18%22 stroke=%22%23A78BFA%22 stroke-width=%222.2%22 stroke-linecap=%22round%22/%3E%3Ccircle cx=%2212%22 cy=%2212%22 r=%222.2%22 fill=%22%23A78BFA%22/%3E%3C/svg%3E",
  },
};

export const viewport = { themeColor: "#06070A" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <head>
        <link rel="stylesheet" href="https://unpkg.com/@phosphor-icons/web@2.1.1/src/regular/style.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
