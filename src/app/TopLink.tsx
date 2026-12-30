"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** A header link that marks the page you're on. */
export default function TopLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} aria-current={usePathname() === href ? "page" : undefined}>{children}</Link>;
}
