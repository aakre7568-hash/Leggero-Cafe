import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Leggero Cafe System",
  description: "Full management dashboard for Leggero Cafe",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("leggero:theme");var ok=["espresso","matcha","terracotta","ocean","berry","charcoal","lavender","sunrise","cobalt","rosewood","mint"].indexOf(t)>=0;document.documentElement.setAttribute("data-theme",ok?t:"espresso");document.documentElement.setAttribute("data-dark",localStorage.getItem("leggero:dark-mode")==="true"?"true":"false")}catch(e){document.documentElement.setAttribute("data-theme","espresso");document.documentElement.setAttribute("data-dark","false")}}())`,
          }}
        />
      </head>
      <body className="min-h-full">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
