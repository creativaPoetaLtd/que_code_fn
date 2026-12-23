/**
 * Phone numbers as the sign-up forms keep them: digits only, country code first
 * (react-phone-input-2's value), e.g. "250788123456".
 */

/**
 * Undoes the usual slips when someone types or pastes into a field that already
 * shows "+250": the local "0" (07..., +250 07...) and a pasted "+250" on top of
 * the prefilled one (+250 250 7...).
 */
export const cleanPhone = (value: string): string => {
    const digits = (value || "").replace(/\D/g, "");
    if (/^2502507\d*$/.test(digits) && digits.length > 12) return digits.slice(3);
    if (digits.startsWith("2500")) return "250" + digits.slice(4);
    if (/^07\d{0,8}$/.test(digits)) return "250" + digits.slice(1);
    return digits;
};

/** A message to show under the field, or true when the number looks right. */
export const checkPhone = (value: string): true | string => {
    const digits = cleanPhone(value);
    if (digits.length <= 3) return "Phone number is required";
    if (digits.startsWith("250")) {
        return /^2507\d{8}$/.test(digits) || "Enter a Rwandan number like +250 788 123 456";
    }
    return (digits.length >= 8 && digits.length <= 15) || "Enter a valid phone number";
};
