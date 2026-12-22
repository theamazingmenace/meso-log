/** Letters and digits only, so ids can sit in a URL hash. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('')
