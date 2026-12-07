import { Sofia_Sans, Sofia_Sans_Condensed } from "next/font/google";

const body = Sofia_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-body", display: "swap" });
const condensed = Sofia_Sans_Condensed({ subsets: ["latin", "latin-ext"], variable: "--font-condensed", display: "swap" });

export const fontClasses = `${body.variable} ${condensed.variable}`;
