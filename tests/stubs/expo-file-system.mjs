// Stand-in for the phone's file module in Node tests (tests/alias.mjs): nothing on a phone to keep or tidy.
const none = () => { throw new Error('No file module in Node tests'); };
export class File { constructor() { none(); } }
export class Directory { constructor() { none(); } }
export const Paths = { get cache() { return none(); }, get document() { return none(); }, get availableDiskSpace() { return none(); } };
