/**
 * One still picture of Amr that shows what a screen's message is about (an empty
 * shelf, a room waiting for its host). There is a module per picture beside this
 * file, so a page's JavaScript carries only the ones it shows.
 */
export interface AmrPicture {
  src: string;
  /** Its width in the file; every one is AMR_PICTURE_H tall, so he is one size in all of them. */
  w: number;
  alt: string;
}

export const AMR_PICTURE_H = 288;
