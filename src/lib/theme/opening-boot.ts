/**
 * Home's opening is set in a different place almost every time, and only the team room
 * is in the page's HTML. When the next one is set elsewhere, this says so on <html>
 * before the first paint, and the panel waits with clean paper instead of inking in a
 * room it would have to wipe off again (components/home/opening). Where bytes are counted
 * the team room is the whole opening, so there it's never held back (the same lines as
 * engine/company/gate.ts, `lineIsOpen`).
 *
 * Constants only: the server layout inlines the script (components/layout/document-boot).
 */

/** Under the `agile-toolkit:` prefix, so "Clear data on this browser" removes it too. */
export const OPENING_KEY = "agile-toolkit:home:opening";
/** On <html>: the place the next opening is set in, when it isn't the team room. */
export const OPENING_PLACE_ATTR = "data-opening-place";

export const OPENING_BOOT_SCRIPT = `(function(){try{var c=navigator.connection||{},p=location.pathname==="/"&&!c.saveData&&(!c.effectiveType||c.effectiveType==="4g")&&JSON.parse(localStorage.getItem("${OPENING_KEY}")||"{}").place;if(p&&p!=="room")document.documentElement.setAttribute("${OPENING_PLACE_ATTR}",p)}catch(e){}})()`;
