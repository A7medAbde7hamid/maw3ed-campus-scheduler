// Approval delegation: a department head can hand the approve step to a
// colleague for a bounded period (a holiday, a secondment). The row is the
// authority; the edge function reads it on every transition, so a delegation
// that has not started or has expired allows nothing.
export type Delegation = {
  department_id: string;
  delegate_id: string;
  delegator_id: string;
  starts_on: string;
  ends_on: string;
  active: boolean;
};

// Dates are plain yyyy-mm-dd strings, so a string comparison is a date comparison.
export function delegationCovers(row: Pick<Delegation, "starts_on" | "ends_on" | "active">, today: string): boolean {
  if (!row.active) return false;
  const day = today.slice(0, 10);
  return day >= String(row.starts_on).slice(0, 10) && day <= String(row.ends_on).slice(0, 10);
}

export function delegatedDepartments(rows: Pick<Delegation, "department_id" | "starts_on" | "ends_on" | "active">[], today: string): Set<string> {
  const covered = new Set<string>();
  for (const row of rows) if (delegationCovers(row, today)) covered.add(row.department_id);
  return covered;
}
