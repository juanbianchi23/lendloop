"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { SignInButton } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITION_LABELS,
  CONDITIONS,
  STATUS_LABELS,
  type Category,
  type Condition,
} from "@/lib/labels";
import { formatRelativeTime } from "@/lib/time";
import { friendlyError } from "@/lib/errors";

type Tab =
  | "board"
  | "listings"
  | "requests"
  | "incoming"
  | "loans"
  | "admin";

const TABS: { id: Tab; label: string }[] = [
  { id: "board", label: "Board" },
  { id: "listings", label: "My listings" },
  { id: "requests", label: "My requests" },
  { id: "incoming", label: "Incoming requests" },
  { id: "loans", label: "Loans" },
];

function todayInputValue() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysInput(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function Dashboard() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const ensureCurrentUser = useMutation(api.users.ensureCurrentUser);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("board");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    ensureCurrentUser()
      .then(() => setReady(true))
      .catch((err: unknown) => {
        setError(friendlyError(err, "Could not load profile."));
      });
  }, [ensureCurrentUser, isAuthenticated]);

  const me = useQuery(api.users.me, ready ? {} : "skip");

  if (isLoading) {
    return <p className="px-5 py-10 text-muted">Checking your session…</p>;
  }

  if (!isAuthenticated) {
    return (
      <main className="mx-auto max-w-xl px-5 py-16 text-center">
        <h1 className="text-3xl font-semibold">Sign in to use the board</h1>
        <p className="mt-3 text-muted">
          Listing tools, requesting loans, and approving neighbors all need an
          account.
        </p>
        <div className="mt-6">
          <SignInButton mode="modal">
            <button className="rounded-full bg-forest px-5 py-3 text-sm font-medium text-white">
              Sign in to lend or borrow
            </button>
          </SignInButton>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-5 py-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold">Neighborhood board</h1>
          <p className="mt-1 text-muted">
            {me
              ? `Signed in as ${me.displayName}${me.role === "admin" ? " · admin" : ""}${me.isTrustedLender ? " · trusted lender" : ""}`
              : "Loading your profile…"}
          </p>
        </div>
        <SampleDataButton
          onError={setError}
          onNotice={setNotice}
        />
      </div>

      {error ? (
        <p className="rounded-2xl border border-clay/30 bg-clay/10 px-4 py-3 text-sm text-clay">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-2xl border border-forest/20 bg-forest/10 px-4 py-3 text-sm text-forest-dark">
          {notice}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-full px-4 py-2 text-sm ${
              tab === item.id
                ? "bg-forest text-white"
                : "border border-line bg-paper-strong"
            }`}
          >
            {item.label}
          </button>
        ))}
        {me?.role === "admin" ? (
          <button
            onClick={() => setTab("admin")}
            className={`rounded-full px-4 py-2 text-sm ${
              tab === "admin"
                ? "bg-forest text-white"
                : "border border-line bg-paper-strong"
            }`}
          >
            Admin
          </button>
        ) : null}
      </div>

      {!ready ? (
        <p className="text-muted">Preparing your LendLoop profile…</p>
      ) : tab === "board" ? (
        <BoardPanel
          currentUserId={me?._id}
          onError={setError}
          onNotice={setNotice}
        />
      ) : tab === "listings" ? (
        <ListingsPanel onError={setError} onNotice={setNotice} />
      ) : tab === "requests" ? (
        <MyRequestsPanel onError={setError} onNotice={setNotice} />
      ) : tab === "incoming" ? (
        <IncomingPanel onError={setError} onNotice={setNotice} />
      ) : tab === "loans" ? (
        <LoansPanel onError={setError} onNotice={setNotice} />
      ) : (
        <AdminPanel onError={setError} onNotice={setNotice} />
      )}
    </main>
  );
}

function SampleDataButton({
  onError,
  onNotice,
}: {
  onError: (value: string | null) => void;
  onNotice: (value: string | null) => void;
}) {
  const loadSample = useMutation(api.seed.loadSampleNeighborhood);
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        onError(null);
        onNotice(null);
        try {
          await loadSample();
          onNotice("Sample neighborhood loaded. You can request a tool or review incoming requests.");
        } catch (err) {
          onError(friendlyError(err, "Could not load sample data."));
        } finally {
          setBusy(false);
        }
      }}
      className="rounded-full border border-line bg-paper-strong px-4 py-2 text-sm"
    >
      {busy ? "Loading sample…" : "Load sample neighborhood"}
    </button>
  );
}

function BoardPanel({
  currentUserId,
  onError,
  onNotice,
}: {
  currentUserId?: Id<"users">;
  onError: (value: string | null) => void;
  onNotice: (value: string | null) => void;
}) {
  const [category, setCategory] = useState<Category | "all">("all");
  const tools = useQuery(
    api.tools.listBoard,
    category === "all" ? {} : { category },
  );
  const createRequest = useMutation(api.requests.create);
  const [selected, setSelected] = useState<Id<"tools"> | null>(null);
  const [startDate, setStartDate] = useState(todayInputValue());
  const [endDate, setEndDate] = useState(addDaysInput(2));
  const [note, setNote] = useState("");

  const selectedTool = useMemo(
    () => tools?.find((tool) => tool._id === selected) ?? null,
    [selected, tools],
  );
  const requestFormRef = useRef<HTMLElement | null>(null);

  return (
    <section className="grid gap-6 lg:grid-cols-[1.4fr_0.8fr]">
      <div className="order-2 lg:order-1">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setCategory("all")}
            className={`rounded-full px-3 py-1.5 text-sm ${
              category === "all" ? "bg-ink text-white" : "border border-line"
            }`}
          >
            All
          </button>
          {CATEGORIES.map((item) => (
            <button
              key={item}
              onClick={() => setCategory(item)}
              className={`rounded-full px-3 py-1.5 text-sm ${
                category === item ? "bg-ink text-white" : "border border-line"
              }`}
            >
              {CATEGORY_LABELS[item]}
            </button>
          ))}
        </div>
        {tools === undefined ? (
          <p className="text-muted">Loading tools…</p>
        ) : tools.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line bg-paper-strong px-4 py-8 text-muted">
            No tools on the board yet. List one, or load the sample neighborhood.
          </p>
        ) : (
          <ul className="grid gap-3">
            {tools.map((tool) => (
              <li
                key={tool._id}
                className="rounded-2xl border border-line bg-paper-strong p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-medium">{tool.name}</p>
                    <p className="text-sm text-muted">
                      {CATEGORY_LABELS[tool.category]} ·{" "}
                      {CONDITION_LABELS[tool.condition]} ·{" "}
                      {STATUS_LABELS[tool.status]}
                    </p>
                    <p className="mt-2 text-sm leading-6">{tool.description}</p>
                    <p className="mt-2 text-sm text-muted">
                      Listed by {tool.ownerDisplayName}
                      {tool.ownerIsTrusted ? " · Trusted lender" : ""}
                    </p>
                  </div>
                  {tool.ownerId !== currentUserId && tool.status !== "on_loan" ? (
                    <button
                      onClick={() => {
                        setSelected(tool._id);
                        requestFormRef.current?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                      }}
                      className="rounded-full bg-forest px-3 py-1.5 text-sm text-white"
                    >
                      Request
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <aside
        ref={requestFormRef}
        className="order-1 h-fit rounded-3xl border border-line bg-paper-strong p-5 lg:order-2"
      >
        <h2 className="text-lg font-semibold">Request a loan</h2>
        {selectedTool ? (
          <form
            className="mt-4 grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              onError(null);
              onNotice(null);
              try {
                await createRequest({
                  toolId: selectedTool._id,
                  startDate,
                  endDate,
                  note: note || undefined,
                });
                setSelected(null);
                setNote("");
                onNotice(`Request sent for ${selectedTool.name}.`);
              } catch (err) {
                onError(friendlyError(err, "Request failed."));
              }
            }}
          >
            <p className="text-sm text-muted">{selectedTool.name}</p>
            <label className="grid gap-1 text-sm">
              Start
              <input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="rounded-xl border border-line bg-white px-3 py-2"
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              Return by
              <input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className="rounded-xl border border-line bg-white px-3 py-2"
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              Note for the lender
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="min-h-24 rounded-xl border border-line bg-white px-3 py-2"
                maxLength={240}
              />
            </label>
            <button className="rounded-full bg-forest px-4 py-2 text-sm text-white">
              Send request
            </button>
          </form>
        ) : (
          <p className="mt-3 text-sm text-muted">
            Choose a tool from the board to request it for a date range.
          </p>
        )}
      </aside>
    </section>
  );
}

function ListingsPanel({
  onError,
  onNotice,
}: {
  onError: (value: string | null) => void;
  onNotice: (value: string | null) => void;
}) {
  const tools = useQuery(api.tools.listMine);
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const [editingId, setEditingId] = useState<Id<"tools"> | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("power_tools");
  const [condition, setCondition] = useState<Condition>("good");
  const [description, setDescription] = useState("");

  function resetForm() {
    setEditingId(null);
    setName("");
    setCategory("power_tools");
    setCondition("good");
    setDescription("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    onError(null);
    onNotice(null);
    try {
      if (editingId) {
        await updateTool({
          toolId: editingId,
          name,
          category,
          condition,
          description,
        });
        onNotice("Listing updated.");
      } else {
        await createTool({ name, category, condition, description });
        onNotice("Listing published.");
      }
      resetForm();
    } catch (err) {
      onError(friendlyError(err, "Could not save listing."));
    }
  }

  return (
    <section className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
      <form
        onSubmit={onSubmit}
        className="h-fit rounded-3xl border border-line bg-paper-strong p-5"
      >
        <h2 className="text-lg font-semibold">
          {editingId ? "Edit listing" : "List a tool"}
        </h2>
        <div className="mt-4 grid gap-3">
          <label className="grid gap-1 text-sm">
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="rounded-xl border border-line bg-white px-3 py-2"
              required
            />
          </label>
          <label className="grid gap-1 text-sm">
            Category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as Category)}
              className="rounded-xl border border-line bg-white px-3 py-2"
            >
              {CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {CATEGORY_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Condition
            <select
              value={condition}
              onChange={(event) => setCondition(event.target.value as Condition)}
              className="rounded-xl border border-line bg-white px-3 py-2"
            >
              {CONDITIONS.map((item) => (
                <option key={item} value={item}>
                  {CONDITION_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Short description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="min-h-28 rounded-xl border border-line bg-white px-3 py-2"
              required
            />
          </label>
          <div className="flex gap-2">
            <button className="rounded-full bg-forest px-4 py-2 text-sm text-white">
              {editingId ? "Save changes" : "Publish listing"}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-full border border-line px-4 py-2 text-sm"
              >
                Cancel
              </button>
            ) : null}
          </div>
        </div>
      </form>
      <div>
        {tools === undefined ? (
          <p className="text-muted">Loading your listings…</p>
        ) : tools.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-muted">
            You have not listed a tool yet.
          </p>
        ) : (
          <ul className="grid gap-3">
            {tools.map((tool) => (
              <li
                key={tool._id}
                className="rounded-2xl border border-line bg-paper-strong p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{tool.name}</p>
                    <p className="text-sm text-muted">
                      {CATEGORY_LABELS[tool.category]} · {STATUS_LABELS[tool.status]}
                    </p>
                    <p className="mt-2 text-sm">{tool.description}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setEditingId(tool._id);
                        setName(tool.name);
                        setCategory(tool.category);
                        setCondition(tool.condition);
                        setDescription(tool.description);
                      }}
                      className="rounded-full border border-line px-3 py-1.5 text-sm"
                    >
                      Edit
                    </button>
                    <button
                      onClick={async () => {
                        onError(null);
                        onNotice(null);
                        try {
                          await removeTool({ toolId: tool._id });
                          onNotice("Listing removed.");
                        } catch (err) {
                          onError(friendlyError(err, "Could not remove listing."));
                        }
                      }}
                      className="rounded-full border border-clay/40 px-3 py-1.5 text-sm text-clay"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function MyRequestsPanel({
  onError,
  onNotice,
}: {
  onError: (value: string | null) => void;
  onNotice: (value: string | null) => void;
}) {
  const requests = useQuery(api.requests.listMine);
  const cancel = useMutation(api.requests.cancel);
  if (requests === undefined) {
    return <p className="text-muted">Loading your requests…</p>;
  }
  if (requests.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-muted">
        You have not requested a tool yet.
      </p>
    );
  }
  return (
    <ul className="grid gap-3">
      {requests.map((request) => (
        <li
          key={request._id}
          className="rounded-2xl border border-line bg-paper-strong p-4"
        >
          <p className="font-medium">{request.toolName}</p>
          <p className="text-sm text-muted">
            {request.startDate} → {request.endDate} · {STATUS_LABELS[request.status]} ·
            lender {request.lenderDisplayName}
          </p>
          {request.status === "pending" ? (
            <button
              onClick={async () => {
                onError(null);
                onNotice(null);
                try {
                  await cancel({ requestId: request._id });
                  onNotice("Request cancelled.");
                } catch (err) {
                  onError(friendlyError(err, "Could not cancel."));
                }
              }}
              className="mt-3 rounded-full border border-line px-3 py-1.5 text-sm"
            >
              Cancel request
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function IncomingPanel({
  onError,
  onNotice,
}: {
  onError: (value: string | null) => void;
  onNotice: (value: string | null) => void;
}) {
  const requests = useQuery(api.requests.listIncoming);
  const decide = useMutation(api.requests.decide);
  if (requests === undefined) {
    return <p className="text-muted">Loading incoming requests…</p>;
  }
  if (requests.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-muted">
        No one has asked to borrow your tools yet.
      </p>
    );
  }
  return (
    <ul className="grid gap-3">
      {requests.map((request) => (
        <li
          key={request._id}
          className="rounded-2xl border border-line bg-paper-strong p-4"
        >
          <p className="font-medium">
            {request.borrowerDisplayName} wants {request.toolName}
          </p>
          <p className="text-sm text-muted">
            {request.startDate} → {request.endDate} · {STATUS_LABELS[request.status]}
          </p>
          {request.note ? <p className="mt-2 text-sm">{request.note}</p> : null}
          {request.status === "pending" ? (
            <div className="mt-3 flex gap-2">
              <button
                onClick={async () => {
                  onError(null);
                  onNotice(null);
                  try {
                    await decide({ requestId: request._id, decision: "approved" });
                    onNotice("Request approved. The loan is now active.");
                  } catch (err) {
                    onError(friendlyError(err, "Could not approve."));
                  }
                }}
                className="rounded-full bg-forest px-3 py-1.5 text-sm text-white"
              >
                Approve
              </button>
              <button
                onClick={async () => {
                  onError(null);
                  onNotice(null);
                  try {
                    await decide({ requestId: request._id, decision: "declined" });
                    onNotice("Request declined.");
                  } catch (err) {
                    onError(friendlyError(err, "Could not decline."));
                  }
                }}
                className="rounded-full border border-line px-3 py-1.5 text-sm"
              >
                Decline
              </button>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function LoansPanel({
  onError,
  onNotice,
}: {
  onError: (value: string | null) => void;
  onNotice: (value: string | null) => void;
}) {
  const loans = useQuery(api.loans.listMine);
  const activity = useQuery(api.automation.listRecent);
  const markReturned = useMutation(api.loans.markReturned);
  const me = useQuery(api.users.me);

  if (loans === undefined) {
    return <p className="text-muted">Loading loans…</p>;
  }

  return (
    <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
      <div>
        {loans.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-muted">
            No loans yet. Approve a request to start one.
          </p>
        ) : (
          <ul className="grid gap-3">
            {loans.map((loan) => (
              <li
                key={loan._id}
                className="rounded-2xl border border-line bg-paper-strong p-4"
              >
                <p className="font-medium">{loan.toolName}</p>
                <p className="text-sm text-muted">
                  {loan.startDate} → {loan.endDate} · {STATUS_LABELS[loan.status]} ·
                  borrower {loan.borrowerDisplayName} · lender {loan.lenderDisplayName}
                </p>
                {loan.lastReminderAt ? (
                  <p className="mt-2 text-sm text-clay">
                    Reminder sent {formatRelativeTime(loan.lastReminderAt)}
                  </p>
                ) : null}
                {loan.activity.length > 0 ? (
                  <ul className="mt-3 grid gap-1 text-sm text-muted">
                    {loan.activity.map((event) => (
                      <li key={event._id}>
                        {event.summary} · {formatRelativeTime(event.createdAt)}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {loan.status !== "returned" &&
                (me?._id === loan.lenderId || me?.role === "admin") ? (
                  <button
                    onClick={async () => {
                      onError(null);
                      onNotice(null);
                      try {
                        await markReturned({ loanId: loan._id });
                        onNotice("Loan marked as returned.");
                      } catch (err) {
                        onError(friendlyError(err, "Could not mark returned."));
                      }
                    }}
                    className="mt-3 rounded-full bg-forest px-3 py-1.5 text-sm text-white"
                  >
                    Mark returned
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <aside className="h-fit rounded-3xl border border-line bg-paper-strong p-5">
        <h2 className="text-lg font-semibold">Recent automation</h2>
        {activity === undefined ? (
          <p className="mt-3 text-sm text-muted">Loading activity…</p>
        ) : activity.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            Notifications and reminders will show up here.
          </p>
        ) : (
          <ul className="mt-3 grid gap-2 text-sm">
            {activity.map((event) => (
              <li key={event._id}>
                <p>{event.summary}</p>
                <p className="text-muted">{formatRelativeTime(event.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </section>
  );
}

function AdminPanel({
  onError,
  onNotice,
}: {
  onError: (value: string | null) => void;
  onNotice: (value: string | null) => void;
}) {
  const loans = useQuery(api.loans.listAll);
  const neighbors = useQuery(api.users.listNeighbors);
  const tools = useQuery(api.tools.listBoard, {});
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);
  const markReturned = useMutation(api.loans.markReturned);

  return (
    <section className="grid gap-6">
      <div className="rounded-3xl border border-line bg-paper-strong p-5">
        <h2 className="text-lg font-semibold">Neighbors</h2>
        {neighbors === undefined ? (
          <p className="mt-3 text-sm text-muted">Loading neighbors…</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {neighbors.map((neighbor) => (
              <li
                key={neighbor._id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-3 py-2"
              >
                <p>
                  {neighbor.displayName}
                  {neighbor.role === "admin" ? " · admin" : ""}
                  {neighbor.isTrustedLender ? " · trusted lender" : ""}
                  {neighbor.isSeed ? " · sample neighbor" : ""}
                </p>
                <button
                  onClick={async () => {
                    onError(null);
                    onNotice(null);
                    try {
                      await setTrusted({
                        userId: neighbor._id,
                        isTrustedLender: !neighbor.isTrustedLender,
                      });
                      onNotice(
                        neighbor.isTrustedLender
                          ? `${neighbor.displayName} is no longer a trusted lender.`
                          : `${neighbor.displayName} is now a trusted lender.`,
                      );
                    } catch (err) {
                      onError(friendlyError(err, "Could not update trusted lender."));
                    }
                  }}
                  className="rounded-full border border-line px-3 py-1.5 text-sm"
                >
                  {neighbor.isTrustedLender
                    ? "Remove trusted status"
                    : "Mark trusted lender"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-3xl border border-line bg-paper-strong p-5">
        <h2 className="text-lg font-semibold">All listings</h2>
        {tools === undefined ? (
          <p className="mt-3 text-sm text-muted">Loading listings…</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {tools.map((tool) => (
              <li
                key={tool._id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-3 py-2"
              >
                <p>
                  {tool.name} · {tool.ownerDisplayName} · {STATUS_LABELS[tool.status]}
                </p>
                <button
                  onClick={async () => {
                    onError(null);
                    try {
                      await removeTool({ toolId: tool._id });
                    } catch (err) {
                      onError(friendlyError(err, "Could not remove listing."));
                    }
                  }}
                  className="rounded-full border border-clay/40 px-3 py-1.5 text-sm text-clay"
                >
                  Remove listing
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-3xl border border-line bg-paper-strong p-5">
        <h2 className="text-lg font-semibold">All loans</h2>
        {loans === undefined ? (
          <p className="mt-3 text-sm text-muted">Loading loans…</p>
        ) : loans.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No loans yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {loans.map((loan) => (
              <li
                key={loan._id}
                className="rounded-2xl border border-line px-3 py-3"
              >
                <p className="font-medium">{loan.toolName}</p>
                <p className="text-sm text-muted">
                  {loan.borrowerDisplayName} borrowed from {loan.lenderDisplayName} ·{" "}
                  {STATUS_LABELS[loan.status]}
                </p>
                {loan.lastReminderAt ? (
                  <p className="mt-1 text-sm">
                    Reminder sent {formatRelativeTime(loan.lastReminderAt)}
                  </p>
                ) : null}
                {loan.status !== "returned" ? (
                  <button
                    onClick={async () => {
                      onError(null);
                      onNotice(null);
                      try {
                        await markReturned({ loanId: loan._id });
                        onNotice("Loan marked as returned.");
                      } catch (err) {
                        onError(friendlyError(err, "Could not mark returned."));
                      }
                    }}
                    className="mt-2 rounded-full border border-line px-3 py-1.5 text-sm"
                  >
                    Mark returned
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
