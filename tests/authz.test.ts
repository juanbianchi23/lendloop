import { describe, expect, it } from "vitest";
import {
  canBorrowOwnTool,
  canCancelRequest,
  canDecideRequest,
  canDeleteListing,
  canEditListing,
  canManageTrustedLender,
  canMarkReturned,
  canViewAllLoans,
  canViewLoan,
  canViewRequest,
  type Actor,
} from "../convex/lib/authz";

const owner: Actor = { id: "user_owner", role: "user" };
const borrower: Actor = { id: "user_borrower", role: "user" };
const stranger: Actor = { id: "user_stranger", role: "user" };
const admin: Actor = { id: "user_admin", role: "admin" };

describe("authorization helpers", () => {
  it("lets owners edit their listings and blocks everyone else", () => {
    expect(canEditListing(owner, owner.id)).toBe(true);
    expect(canEditListing(stranger, owner.id)).toBe(false);
    expect(canEditListing(admin, owner.id)).toBe(false);
  });

  it("lets owners and admins delete listings", () => {
    expect(canDeleteListing(owner, owner.id)).toBe(true);
    expect(canDeleteListing(admin, owner.id)).toBe(true);
    expect(canDeleteListing(stranger, owner.id)).toBe(false);
  });

  it("lets only the lender decide a request", () => {
    expect(canDecideRequest(owner, owner.id)).toBe(true);
    expect(canDecideRequest(borrower, owner.id)).toBe(false);
    expect(canDecideRequest(admin, owner.id)).toBe(false);
  });

  it("lets only the borrower cancel a request", () => {
    expect(canCancelRequest(borrower, borrower.id)).toBe(true);
    expect(canCancelRequest(owner, borrower.id)).toBe(false);
  });

  it("scopes request and loan visibility", () => {
    expect(canViewRequest(owner, borrower.id, owner.id)).toBe(true);
    expect(canViewRequest(borrower, borrower.id, owner.id)).toBe(true);
    expect(canViewRequest(admin, borrower.id, owner.id)).toBe(true);
    expect(canViewRequest(stranger, borrower.id, owner.id)).toBe(false);

    expect(canViewLoan(owner, borrower.id, owner.id)).toBe(true);
    expect(canViewLoan(stranger, borrower.id, owner.id)).toBe(false);
    expect(canViewAllLoans(admin)).toBe(true);
    expect(canViewAllLoans(owner)).toBe(false);
  });

  it("lets the lender or an admin mark a loan returned", () => {
    expect(canMarkReturned(owner, owner.id)).toBe(true);
    expect(canMarkReturned(admin, owner.id)).toBe(true);
    expect(canMarkReturned(borrower, owner.id)).toBe(false);
  });

  it("restricts trusted-lender changes to admins", () => {
    expect(canManageTrustedLender(admin)).toBe(true);
    expect(canManageTrustedLender(owner)).toBe(false);
  });

  it("blocks borrowing your own tool", () => {
    expect(canBorrowOwnTool(owner.id, owner.id)).toBe(false);
    expect(canBorrowOwnTool(borrower.id, owner.id)).toBe(true);
  });
});
