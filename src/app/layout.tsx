import type { Metadata, Viewport } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import "./globals.css";
import { APP_NAME } from "@/lib/brand";
import Logo from "./Logo";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/auth/session";
import { getDb } from "@/db";
import { unreadCount } from "@/alerts/engine";
import { openFlagCount } from "@/deals/flags";
import { inboxHealth } from "@/ops/health";
import { lastBackup } from "@/ops/backup";
import { greeting } from "@/lib/dates";
import NavMenu from "./NavMenu";
import TopLink from "./TopLink";
import { logoutAction } from "./actions";

// Fonts are files inside the app (see fonts/NOTICE.txt); nothing loads from another site.
const headingFont = localFont({ src: "./fonts/big-shoulders-latin-wght-normal.woff2", weight: "100 900", variable: "--font-heading", display: "swap" });
const bodyFont = localFont({ src: "./fonts/ibm-plex-sans-latin-wght-normal.woff2", weight: "100 700", variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Deals collected from retailer promotional emails.",
  // The app has its own light and dark themes; this tells the Dark Reader extension not to darken it a second time.
  other: { "darkreader-lock": "true" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#23423c" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const savedTheme = (await cookies()).get("cc_theme")?.value;
  const theme = savedTheme === "light" || savedTheme === "dark" ? savedTheme : undefined;
  const db = user ? getDb() : null;
  const unread = user?.terms_accepted && db ? unreadCount(db, user.id) : 0;
  const reports = user?.is_admin && db ? openFlagCount(db) : 0;
  // Admins see a banner when the inbox hasn't been read for a day or the last backup failed; the
  // email alert can't help if the same Gmail login is what broke.
  const health = user?.is_admin && db ? inboxHealth(db) : null;
  const backup = user?.is_admin && db ? lastBackup(db) : null;
  return (
    // suppressHydrationWarning: browser extensions (e.g. Dark Reader) add attributes to <html> before React loads.
    <html lang="en" data-theme={theme} className={`${headingFont.variable} ${bodyFont.variable}`} suppressHydrationWarning>
      <body>
        <header className="site-header">
          <div className="head-left">
            <NavMenu badge={unread + reports}>
              <Link href="/">Deals</Link>
              <Link href="/compare">Compare</Link>
              {user?.terms_accepted ? (
                <>
                  <Link href="/alerts">Alerts{unread > 0 && <span className="badge">{unread}</span>}</Link>
                  {user.is_admin && <Link href="/reports">Reports{reports > 0 && <span className="badge">{reports}</span>}</Link>}
                  {user.is_admin && <Link href="/users">People</Link>}
                  {user.is_admin && <Link href="/senders">Senders</Link>}
                  <Link href="/account">Account</Link>
                  <form action={logoutAction}><button className="linklike">Log out</button></form>
                </>
              ) : (
                !user && <Link href="/login">Sign in</Link>
              )}
            </NavMenu>
            <Link href="/" className="brand"><Logo size={34} />{APP_NAME}</Link>
            {/* The everyday pages in the open on wide screens; everything else stays in the menu. */}
            <nav className="topnav" aria-label="Main">
              <TopLink href="/">Deals</TopLink>
              <TopLink href="/compare">Compare</TopLink>
              {user?.terms_accepted && <TopLink href="/alerts">Alerts{unread > 0 && <span className="badge">{unread}</span>}</TopLink>}
            </nav>
          </div>
          {user?.terms_accepted ? <span className="greeting">{greeting(new Date())}, <strong>{user.username}</strong></span> : <span />}
        </header>
        {health && !health.ok && (
          <div className="banner" role="alert">
            The inbox hasn&apos;t been read successfully {health.hoursSince !== null ? `for ${health.hoursSince} hours` : "since this app was set up"}. Check the Senders page, the Gmail app password and the Anthropic key.
          </div>
        )}
        {backup?.error && <div className="banner" role="alert">The last database backup failed: {backup.error}</div>}
        <main className="container">{children}</main>
        <footer className="site-footer">
          Deals come from retailer emails and can end without notice; confirm price and terms on the retailer&apos;s site. <Link href="/terms">Terms and privacy</Link>
        </footer>
      </body>
    </html>
  );
}
