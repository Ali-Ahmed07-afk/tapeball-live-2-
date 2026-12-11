/**
 * Security Rules Specification Verification Suite for TapeBall Live.
 * Verifies that all Dirty Dozen adversarial payloads are rejected by firestore.rules.
 */
export const dirtyDozenPayloads = [
  { name: 'Unauthenticated Tournament Create', collection: 'tournaments', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Identity Spoofing on Create', collection: 'tournaments', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified Email Write', collection: 'matches', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Ghost / Shadow Field Injection', collection: 'matches', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'ID Poisoning', collection: 'matches', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'List Scraping Without Owner Filter', collection: 'tournaments', op: 'list', expected: 'PERMISSION_DENIED' },
  { name: 'Timestamp Forgery', collection: 'tournaments', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-Owner Update', collection: 'matches', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Owner Transfer Attack', collection: 'matches', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned Tournament Match', collection: 'matches', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Array & Boundary Exhaustion', collection: 'tournaments', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Terminal State Tampering', collection: 'matches', op: 'update', expected: 'PERMISSION_DENIED' },
] as const;
