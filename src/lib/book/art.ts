/**
 * The book's cover panels and the site's share images, committed under
 * public/media with the first 8 hex chars of their SHA-256 in the name, so
 * next.config.mjs can serve /media/* with a year-long immutable cache.
 *
 * scripts/render-book-art.py makes the page covers and share images: the
 * cover is the proof's front cover cut at its trim, and the share images are
 * lettered in the site's own fonts. To replace one, run the script, paste the
 * names it prints here and delete the old files (test/book/art.test.ts checks
 * each name matches its bytes, and that nothing else is in the folder). Its
 * output is the same every run, so an unchanged file keeps its name.
 *
 * Volume 1's 3D viewer uses the November print proof. Volume 2 uses the
 * supplied ebook cover and the final page of its PDF. Keep the preview
 * URLs in sync with public/comic-preview.js.
 */

/** The front cover, square like the printed book. */
export const COVER_SIZE = 1080;
export const COVER_URL = "/media/cover-1080.5f45323b.webp";
/**
 * For the book intro and the high-density /book poster. Packed tighter than
 * the others, since it's on show for a second, in motion, and a phone on a slow
 * line has about a second to fetch it before the cover opens. This one was cut
 * from the 1080 cover above, at the script's size and quality, without the proof
 * at hand; a run from the proof will give it another name.
 */
export const COVER_INTRO_SIZE = 720;
export const COVER_INTRO_URL = "/media/cover-720.e76ba747.webp";
/** Half the size, for the home page's card; /book takes it only on a 1x screen. */
export const COVER_SMALL_SIZE = 540;
export const COVER_SMALL_URL = "/media/cover-540.79ec4d70.webp";

/** Only fetched when a reader opens the 3D preview. */
export const PREVIEW_FRONT_URL = "/media/agile-v1-front.548b9854.webp";
export const PREVIEW_BACK_URL = "/media/agile-v1-back.b4abd9a0.webp";
export const PREVIEW_SPINE_URL = "/media/agile-v1-spine.f604f881.webp";

/** Save the 1080 px cover for full-size links and the second book's 3D model. */
export const VOLUME_TWO_COVER_URL = "/media/agile-v2-front.42920325.webp";
export const VOLUME_TWO_POSTER_URL = "/media/agile-v2-front-720.2068c6ae.webp";
export const VOLUME_TWO_SMALL_URL = "/media/agile-v2-front-small.6e319ea1.webp";
export const VOLUME_TWO_BACK_URL = "/media/agile-v2-back.e6daa60c.webp";

/** 1200 x 630, the size link previews ask for. */
export const SHARE_SIZE = { width: 1200, height: 630 } as const;
/** The book's cover beside its title, for /book and the comics without a story. */
export const BOOK_SHARE_URL = "/media/share-book.a53dc6d5.jpg";
/** Amr waving beside the toolkit's name, for every other page. */
export const SITE_SHARE_URL = "/media/share-site.2525b046.jpg";
