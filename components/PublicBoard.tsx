"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { Show, SignInButton } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS } from "@/lib/labels";

export function PublicBoard() {
  const tools = useQuery(api.tools.listAvailablePublic);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-5 py-10">
      <section className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-forest">
            LendLoop
          </p>
          <h1 className="mt-3 max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Borrow what you need. Lend what you don&apos;t.
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-8 text-muted">
            A simple board for neighbors to share drills, tents, mixers, and the
            other things that sit unused most of the year.
          </p>
          <div className="mt-6">
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button className="rounded-full bg-forest px-5 py-3 text-sm font-medium text-white hover:bg-forest-dark">
                  Sign in to lend or borrow
                </button>
              </SignInButton>
            </Show>
            <Show when="signed-in">
              <Link
                href="/dashboard"
                className="inline-flex rounded-full bg-forest px-5 py-3 text-sm font-medium text-white hover:bg-forest-dark"
              >
                Open the board
              </Link>
            </Show>
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-paper-strong p-5 shadow-sm">
          <p className="text-sm text-muted">On the board right now</p>
          <p className="mt-2 text-3xl font-semibold">
            {tools === undefined ? "…" : tools.length}
          </p>
          <p className="mt-1 text-sm text-muted">
            Available tools, shown without owner details.
          </p>
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold">Available tools</h2>
            <p className="mt-1 text-sm text-muted">
              Names and categories only on this public page. Open the dashboard to
              see details and request a loan.
            </p>
          </div>
        </div>

        {tools === undefined ? (
          <p className="rounded-2xl border border-line bg-paper-strong px-4 py-8 text-muted">
            Loading the neighborhood board…
          </p>
        ) : tools.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line bg-paper-strong px-4 py-8 text-muted">
            No tools are listed yet. Sign in to add the first one.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((tool) => (
              <li
                key={tool._id}
                className="rounded-2xl border border-line bg-paper-strong p-4"
              >
                <p className="text-lg font-medium">{tool.name}</p>
                <p className="mt-1 text-sm text-muted">
                  {CATEGORY_LABELS[tool.category]}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
