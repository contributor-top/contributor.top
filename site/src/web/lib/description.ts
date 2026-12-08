/** About what a search result shows of a meta description. */
export const MAX_DESCRIPTION = 155;

/**
 * The description that names as many of `logins` as fit in MAX_DESCRIPTION characters: all of them, or fewer from
 * the end, or none. Without any it may still be longer (a long country name in a wordy language); then it stays so.
 */
export function fitDescription(logins: readonly string[], describe: (logins: readonly string[]) => string): string {
  for (let count = logins.length; count > 0; count--) {
    const text = describe(logins.slice(0, count));
    if ([...text].length <= MAX_DESCRIPTION) return text;
  }
  return describe([]);
}
