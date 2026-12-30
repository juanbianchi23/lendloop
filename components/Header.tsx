"use client";

import Link from "next/link";
import { Show, SignInButton, UserButton } from "@clerk/nextjs";

export function Header() {
  return (
    <header className="border-b border-line/80 bg-paper-strong/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="text-xl font-semibold tracking-tight">LendLoop</span>
          <span className="hidden text-sm text-muted sm:inline">
            neighborhood tools
          </span>
        </Link>
        <nav className="flex items-center gap-3">
          <Show when="signed-in">
            <Link
              href="/dashboard"
              className="rounded-full border border-line px-3 py-1.5 text-sm hover:bg-paper"
            >
              Dashboard
            </Link>
            <UserButton />
          </Show>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="rounded-full bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-forest-dark">
                Sign in to lend or borrow
              </button>
            </SignInButton>
          </Show>
        </nav>
      </div>
    </header>
  );
}
