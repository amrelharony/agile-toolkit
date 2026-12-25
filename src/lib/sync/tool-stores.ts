/**
 * The tool stores that sync for the owner from every page, whether or not
 * their tools have been opened (load-tool-stores.ts loads this file once sync
 * runs). Importing a store is what registers it: createPersistedStore does it
 * as the module loads.
 *
 * A store that registers only when its tool opens leaves out what an owner
 * counts on without opening it: edits made while signed out wait here unsent
 * (unsynced-blobs.ts), so does a tool a restore wrote here
 * (restored-blobs.ts), signing out clears both, a connected AI agent reads and
 * writes an older row than the one here, and a backup made in a fresh browser
 * doesn't have the tool.
 *
 * These are the stores the action files read and write over MCP. The other
 * tool stores live with their pages and sync from the first time the page
 * opens. test/sync/tool-stores.test.ts holds the list to the action files'.
 */

import "@/app/(tools)/estimation-guide/store";
import "@/lib/audience-wall/store";
import "@/lib/card-decks/store";
import "@/lib/feedback-studio/store";
import "@/lib/flow-games/store";
import "@/lib/icebreaker/games-store";
import "@/lib/icebreaker/settings-store";
import "@/lib/know-each-other/store";
import "@/lib/picker/store";
import "@/lib/quick-vote/store";
import "@/lib/relative-sizing/store";
import "@/lib/team-mixer/store";

export {};
