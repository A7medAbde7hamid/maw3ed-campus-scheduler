// Masked national ID for lists (brief PERF-01). The stored last four digits are
// all the students screen is allowed to show without an audited reveal, so the
// formatter is the one place that decides what "masked" looks like.
export function maskNationalId(last4?: string | null): string {
  const digits = String(last4 ?? "").replace(/\D/g, "");
  return digits.length === 4 ? `••••••${digits}` : "••••••••••";
}
