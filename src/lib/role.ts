export type Role = "student" | "alumni";

// Darden graduates in May: a member is a student until May 1 of their
// graduation year, then an alum. `now` defaults to the current time; tests pass
// a fixed date so the result doesn't depend on the day they run.
export function getRole(graduation_year: number, now: Date = new Date()): Role {
  const graduationDate = new Date(`${graduation_year}-05-01`);
  return now < graduationDate ? "student" : "alumni";
}
