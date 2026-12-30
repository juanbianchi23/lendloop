export type Role = "user" | "admin";

export type Actor = {
  id: string;
  role: Role;
};

export function isAdmin(actor: Actor): boolean {
  return actor.role === "admin";
}

export function canEditListing(actor: Actor, ownerId: string): boolean {
  return actor.id === ownerId;
}

export function canDeleteListing(actor: Actor, ownerId: string): boolean {
  return actor.role === "admin" || actor.id === ownerId;
}

export function canDecideRequest(actor: Actor, lenderId: string): boolean {
  return actor.id === lenderId;
}

export function canCancelRequest(actor: Actor, borrowerId: string): boolean {
  return actor.id === borrowerId;
}

export function canViewRequest(
  actor: Actor,
  borrowerId: string,
  lenderId: string,
): boolean {
  return (
    actor.role === "admin" || actor.id === borrowerId || actor.id === lenderId
  );
}

export function canViewLoan(
  actor: Actor,
  borrowerId: string,
  lenderId: string,
): boolean {
  return (
    actor.role === "admin" || actor.id === borrowerId || actor.id === lenderId
  );
}

export function canMarkReturned(actor: Actor, lenderId: string): boolean {
  return actor.role === "admin" || actor.id === lenderId;
}

export function canManageTrustedLender(actor: Actor): boolean {
  return actor.role === "admin";
}

export function canViewAllLoans(actor: Actor): boolean {
  return actor.role === "admin";
}

export function canBorrowOwnTool(actorId: string, ownerId: string): boolean {
  return actorId !== ownerId;
}
