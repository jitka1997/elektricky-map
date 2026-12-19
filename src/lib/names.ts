/**
 * The name to show for a user: a name they chose on their profile, shown in
 * full; otherwise the first word of their Google name.
 */
export const shortName = (
  userName: string | null,
  customName?: string | null
): string =>
  customName?.trim() || (userName ? userName.trim().split(' ')[0] : '')

/** "Bára", "Bára and Timea", "You, Bára and Timea". */
export const listNames = (names: string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
