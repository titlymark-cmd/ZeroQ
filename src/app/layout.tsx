import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "ZeroQ | Senior School Admissions", description: "A simpler, clearer path to senior school admission.", icons: { icon: "/icon.webp" } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }