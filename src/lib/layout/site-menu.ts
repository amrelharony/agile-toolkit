/**
 * Opening the site's menu (the phone's sidebar) and its search from a page
 * that has the header's place to itself: a phone's Canvas board, whose own
 * bar has the menu button. app-shell listens.
 */
export const OPEN_SITE_MENU_EVENT = "site-menu-open";
export const OPEN_SITE_SEARCH_EVENT = "site-search-open";

export function openSiteMenu(): void {
  document.dispatchEvent(new Event(OPEN_SITE_MENU_EVENT));
}

export function openSiteSearch(): void {
  document.dispatchEvent(new Event(OPEN_SITE_SEARCH_EVENT));
}
