import { exampleId } from "@/lib/utils/example-id";
import type {
  ProductBox,
  ProductGame,
  ProductGameItem,
  ProductGameKind,
  ProductTreeLeaf,
  TreeRing,
} from "@/lib/stores/workspace-types";
import { aYearOn, lookBackQuestion } from "@/lib/buy-a-feature/product-games";

/**
 * One example game per kind, all about a "Checkout app", saved with an
 * example id: Clear example removes them, and they are never sent,
 * counted or logged. Our own words throughout.
 */

const PRODUCT = "Checkout app";

/** The example game's id for a kind. */
export const exampleGameId = (kind: ProductGameKind) => exampleId(`pgame-${kind}`);

/** A tree: 4 branches, 12 leaves, one of them taken off (it was on Later), one not placed yet. */
function tree(now: string): ProductGame {
  const branches = [
    { id: "ex-payments", label: "Payments" },
    { id: "ex-delivery", label: "Delivery" },
    { id: "ex-accounts", label: "Accounts" },
    { id: "ex-support", label: "Support" },
  ];
  const at: [string, TreeRing | null, string | null, number?][] = [
    ["Card payments", "roots", "ex-payments"],
    ["Pay with a saved card", "near", "ex-payments", 6],
    ["Split the bill with friends", "later", "ex-payments", 3],
    ["Pay by voice", "someday", "ex-payments", 1],
    ["Order tracking", "trunk", "ex-delivery"],
    ["Choose a delivery slot", "near", "ex-delivery", 5],
    ["Drone drop-off", "someday", "ex-delivery"],
    ["One-page checkout", "trunk", "ex-accounts"],
    ["Check out as a guest", "near", "ex-accounts", 4],
    ["Family accounts", "later", "ex-accounts", 2],
    ["Printed receipts by post", "off", "ex-support"],
    ["Live chat with a person", null, null, 4],
  ];
  const order = new Map<string, number>();
  const leaves: ProductTreeLeaf[] = at.map(([text, ring, row, votes], i) => {
    const cell = `${ring}/${row}`;
    const n = order.get(cell) ?? 0;
    order.set(cell, n + 1);
    const leaf: ProductTreeLeaf = { id: `ex-leaf-${i + 1}`, text, col: ring, row, order: n };
    if (votes) leaf.votes = votes;
    if (ring === "off") leaf.wasRing = "later";
    return leaf;
  });
  return {
    id: exampleGameId("tree"),
    kind: "tree",
    title: PRODUCT,
    branches,
    leaves,
    status: "open",
    createdAt: now,
    updatedAt: now,
  };
}

/** Three teams' boxes; two points show on more than one box. */
function box(now: string): ProductGame {
  const make = (
    key: string,
    team: string,
    name: string,
    tagline: string,
    picture: string,
    front: string[],
    back: string[]
  ): ProductBox => ({
    id: `ex-box-${key}`,
    team,
    sections: {
      name: [{ id: `ex-${key}-name`, text: name }],
      tagline: [{ id: `ex-${key}-tagline`, text: tagline }],
      picture: [{ id: `ex-${key}-picture`, text: picture }],
      front: front.map((text, i) => ({ id: `ex-${key}-f${i + 1}`, text })),
      back: back.map((text, i) => ({ id: `ex-${key}-b${i + 1}`, text })),
    },
  });
  return {
    id: exampleGameId("box"),
    kind: "box",
    title: PRODUCT,
    boxes: [
      make(
        "blue",
        "Blue table",
        "Tap & Go",
        "Your basket, paid before you put the phone down",
        "A phone with one big green button on the screen",
        ["Pay in one tap", "Saved cards", "Works on a slow signal"],
        ["Card, wallet or bank transfer", "Receipt by email", "Works with your shop's loyalty card"]
      ),
      make(
        "green",
        "Green table",
        "FastLane",
        "Skip the queue at the virtual till",
        "A shopping trolley with racing stripes",
        ["Pay in one tap", "Pick your delivery slot", "Track the van on a map"],
        ["Slots every hour, seven days a week", "Change the slot up to an hour before"]
      ),
      make(
        "orange",
        "Orange table",
        "Basket Buddy",
        "Shop together, pay apart",
        "Two hands holding one basket",
        ["Split the bill with friends", "Saved cards"],
        ["Up to six people on one basket", "Each person pays their share"]
      ),
    ],
    status: "open",
    createdAt: now,
    updatedAt: now,
  };
}

/** Ten answers, grouped in three themes. */
function future(now: string): ProductGame {
  const date = aYearOn(now.slice(0, 10));
  const lines: [string, number][] = [
    ["I paid in seconds on the bus", 4],
    ["I never type my card number any more", 3],
    ["Checkout stopped asking me for my address twice", 2],
    ["I finish the order before my coffee is ready", 1],
    ["My card wasn't declined once all year", 3],
    ["When a payment failed, it told me why and what to do", 2],
    ["No more charges taken twice", 2],
    ["My flatmates and I fill one basket for the week", 3],
    ["We split the takeaway bill without the maths", 2],
    ["My mum adds things to our basket from her phone", 1],
  ];
  const answers: ProductGameItem[] = lines.map(([text, votes], i) => ({
    id: `ex-ans-${i + 1}`,
    text,
    votes,
  }));
  const ids = (from: number, to: number) => answers.slice(from, to).map((a) => a.id);
  return {
    id: exampleGameId("future"),
    kind: "future",
    title: PRODUCT,
    date,
    question: lookBackQuestion(PRODUCT, date),
    answers,
    themes: [
      { id: "ex-theme-fast", name: "Checkout takes seconds", answerIds: ids(0, 4) },
      { id: "ex-theme-trust", name: "Payments people can trust", answerIds: ids(4, 7) },
      { id: "ex-theme-together", name: "Shopping together", answerIds: ids(7, 10) },
    ],
    status: "open",
    createdAt: now,
    updatedAt: now,
  };
}

/** The example game for a kind, started `now`. */
export function buildProductGameExample(kind: ProductGameKind, now: string): ProductGame {
  return kind === "tree" ? tree(now) : kind === "box" ? box(now) : future(now);
}
