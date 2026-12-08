/** Digits only. Does not apply a trailing-digit shortcut. */
export function phoneDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

/**
 * Indian mobiles match as 10 digits, 91 plus those digits, or +91.
 * Any other length must match the full digit string.
 * A shared last-10 is not enough for an international number.
 */
export function crmNumbersMatch(
  logged: string | null | undefined,
  target: string | null | undefined,
): boolean {
  const left = phoneDigits(logged);
  const right = phoneDigits(target);
  if (!left || !right) return false;
  if (left === right) return true;
  const leftIndian = indianNational(left);
  const rightIndian = indianNational(right);
  return leftIndian != null && leftIndian === rightIndian;
}

function indianNational(digits: string): string | null {
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return null;
}
