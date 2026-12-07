import type { ReactNode } from "react";
import { Document, metadataFor } from "../document";

export { viewport } from "../document";
export const metadata = metadataFor("tr");

export default function Layout({ children }: { children: ReactNode }) {
  return <Document locale="tr">{children}</Document>;
}
