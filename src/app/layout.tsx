import type { Metadata } from "next";
import "./globals.css";
import ActionFeedback from "@/components/action-feedback";
export const metadata: Metadata = { title: "ZeroQ | Senior School Admissions", description: "A simpler, clearer path to senior school admission.", icons: { icon: "/icon.webp" } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}<ActionFeedback /></body></html>; }