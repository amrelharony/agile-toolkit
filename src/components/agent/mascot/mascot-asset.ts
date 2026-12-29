/**
 * Amr's sprite sheet, served to every visitor.
 *
 * It is `final/spritesheet-extended.png` from the Amr pet pack, converted to
 * WebP at q88 (~490 KB instead of 1.9 MB) and committed under public/mascot with
 * the first 8 hex chars of its SHA-256 in the name, so next.config.mjs can serve
 * /mascot/* with a year-long immutable cache.
 *
 * To replace the sheet: convert it, rename the output to
 * `amr.<new sha256 prefix>.webp`, update this constant and delete the old file
 * (test/agent/mascot-asset.test.ts checks the name matches the bytes). Never add
 * the pack's photo boards, decoded rows or QA files to public/.
 */
export const MASCOT_SPRITE_URL = "/mascot/amr.91fc1db8.webp";

/**
 * The unchanged waiting frame for empty states. Repack the POSES.waiting
 * cell (column 3, row 6, zero-based, 192 × 208) as lossless WebP when the
 * source sheet changes. Keep its content hash in the filename.
 */
export const MASCOT_WAITING_URL = "/mascot/amr-waiting.73a5179b.webp";

/**
 * Amr waving in the comic intros, on its own so a phone doesn't wait for the
 * whole sheet above (~490 KB) to see one gesture: about 37 KB, two frames side
 * by side, each the sheet's cell at twice the size, so he is sharp on a phone's
 * screen too. The frames are the 2nd and 3rd of sheet R06, the pair the pet's
 * own wave swings between.
 *
 * To rebuild it when R06 changes: from amr-r06@2x, cut cells 1 and 2 (384 × 448,
 * zero-based), drop the 32 px of headroom from their tops, and save them as one
 * WebP at q88 under the new content hash.
 */
export const MASCOT_WAVE_URL = "/mascot/amr-wave.c1a0cc96.webp";
export const MASCOT_WAVE = { frames: 2, fps: 5 } as const;
