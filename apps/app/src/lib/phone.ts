/** Garde les 9 chiffres du numéro national, quel que soit le format saisi. */
export function nationalDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00237")) digits = digits.slice(5);
  else if (digits.startsWith("237") && digits.length === 12) digits = digits.slice(3);
  return digits;
}

/** « 699123456 » → « 6 99 12 34 56 ». */
export function formatPhone(raw: string): string {
  const d = nationalDigits(raw).slice(0, 9);
  return [d.slice(0, 1), d.slice(1, 3), d.slice(3, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
}

/** Numéro mobile camerounais : 9 chiffres commençant par 6. */
export const isValidPhone = (raw: string) => /^6\d{8}$/.test(nationalDigits(raw));

export const toE164 = (raw: string) => `+237${nationalDigits(raw)}`;
