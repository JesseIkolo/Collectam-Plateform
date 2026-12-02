/** Mêmes règles que l'API (server/services/passwordPolicy.js). */
export const MIN_LENGTH = 12;
export const hasLength = (password: string) => password.length >= MIN_LENGTH;
export const hasMix = (password: string) => /\p{L}/u.test(password) && /\d/.test(password);
