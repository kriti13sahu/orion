import assert from "node:assert/strict";
import test from "node:test";
import { getRole } from "../src/lib/role";

test("a member is a student before May 1 of their graduation year", () => {
  assert.equal(getRole(2027, new Date("2026-12-14T12:00:00Z")), "student");
  assert.equal(getRole(2027, new Date("2027-04-30T12:00:00Z")), "student");
});

test("a member becomes an alum on May 1 of their graduation year", () => {
  assert.equal(getRole(2027, new Date("2027-05-01T00:00:00Z")), "alumni");
  assert.equal(getRole(2027, new Date("2027-06-15T12:00:00Z")), "alumni");
});

test("earlier classes are alumni and later classes are students", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  assert.equal(getRole(2015, now), "alumni");
  assert.equal(getRole(2028, now), "student");
});

test("the May 1 cutoff is midnight UTC, the evening of April 30 in Virginia", () => {
  // 2027-05-01T00:00Z is 8 p.m. on April 30 Eastern time: the flip happens a few
  // hours early for members in the US. Kept as documented behavior.
  assert.equal(getRole(2027, new Date("2027-04-30T23:59:59Z")), "student");
  assert.equal(getRole(2027, new Date("2027-05-01T00:00:01Z")), "alumni");
});
