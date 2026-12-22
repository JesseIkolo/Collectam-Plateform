// « 6 99 12 34 56 », « 699123456 », « +237 699 12 34 56 », « 00237… » → « +237699123456 ».
// Renvoie null si ce n'est pas un numéro mobile camerounais (9 chiffres commençant par 6).
exports.normalizeCameroonPhone = (raw) => {
    let digits = String(raw ?? '').replace(/\D/g, '');
    if (digits.startsWith('00237')) digits = digits.slice(5);
    else if (digits.startsWith('237') && digits.length === 12) digits = digits.slice(3);
    return /^6\d{8}$/.test(digits) ? `+237${digits}` : null;
};
