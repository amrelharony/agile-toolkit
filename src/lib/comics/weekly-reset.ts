/**
 * When the new weekly editions replaced the old weekly stories (episodes 27
 * on): an ISO instant ("…Z"), or null while that hasn't been set. From that
 * moment each browser moves its marks on the old stories out of the way
 * (lib/comics/reading): a reader's count, streak and time keep them, while the
 * heart, Seen this at work and the read for the new story under the same
 * number start fresh.
 *
 * Never change it once the new editions are out, and never remove it (old
 * backups migrate on restore). It may be set ahead of time: nothing moves
 * before the moment. Before the editions are out a later moment is safe: each
 * browser moves its marks again, up to the new moment, counting nothing twice.
 * Read it inside functions, never once at module load, so tests can move it.
 */
export const WEEKLY_RESET_AT: string | null = null;
