/**
 * The scripted replies of Coaching Studio's practice talk, for when Amr's
 * AI is off, unwanted or paused: what the other person says at each turn of
 * the talk. Each scene has its own lines, and "My own talk" has general
 * ones for each way the person may react. Our own words throughout, at most
 * SCENE_LINE_MAX characters each, roles only, never names.
 *
 * A talk moves through five phases (the practice fallback picks one from
 * your last line): they open, push back, soften, agree a next step, and
 * close.
 *
 * Pure and server-safe: only the practice reply's fallback reads it, so it
 * never loads with the page or the talk.
 */

import type { PracticeStance } from "@/lib/stores/workspace-types";

export const SCENE_PHASES = ["open", "push", "soften", "agree", "close"] as const;
export type ScenePhase = (typeof SCENE_PHASES)[number];

/** The longest scripted line. */
export const SCENE_LINE_MAX = 140;

type PhaseLines = Readonly<Record<ScenePhase, readonly string[]>>;

/** Each scene's lines, by scene id (lib/coaching/scenes). */
export const SCENE_LINES: Readonly<Record<string, PhaseLines>> = {
  "po-mid-sprint": {
    open: [
      "Sure, I've got a few minutes. What's up?",
      "Is this about the requests from last week? Go on.",
      "OK. I hope this is quick, I've got stakeholders waiting.",
    ],
    push: [
      "These requests come from the business. I can't just tell them to wait two weeks.",
      "The team seems to cope. Why is this suddenly a problem?",
      "If I say no, they'll go round me and ask the developers directly.",
    ],
    soften: [
      "Fair point. I hadn't counted how much switching it causes.",
      "I didn't realise three of them landed in one week.",
      "That's true, the urgent ones mostly weren't that urgent.",
    ],
    agree: [
      "OK. Let's hold new requests for Sprint Planning unless it's a real emergency.",
      "Can we agree what counts as urgent? I'll check with you before adding anything.",
    ],
    close: [
      "Thanks for raising it. Let's see how the next sprint goes.",
      "Good talk. Remind me at the retro how it went.",
    ],
  },
  "missing-daily": {
    open: ["Hi. Is something wrong?", "Sure. Is this about the Daily Scrum?"],
    push: [
      "Honestly, I'm busy with real work at that time of day.",
      "Nobody says anything useful there anyway.",
      "I update the board. Isn't that enough?",
    ],
    soften: [
      "I guess I do miss what the others are stuck on.",
      "The timing is the real problem. It breaks up my morning.",
    ],
    agree: [
      "If we keep it to 15 minutes, I'll be there.",
      "Could we try a later time for a sprint? Then I'll come.",
    ],
    close: ["Thanks for asking rather than telling me off.", "OK. I'll see you at the next one."],
  },
  "status-reports": {
    open: ["Yes, what do you need?", "I've a few minutes. Go ahead."],
    push: [
      "I'm answerable for this team. I need to know what's happening every day.",
      "The reports take five minutes. I don't see the problem.",
      "Without them I'm flying blind with my own boss.",
    ],
    soften: [
      "To be fair, I mostly read the first line of each report.",
      "What I really need is to hear about risks early.",
    ],
    agree: [
      "Fine. Walk me through the board once a week, and flag risks straight away.",
      "Let's try the Sprint Review and the board for a month, then check.",
    ],
    close: [
      "Thanks. Let me know if anything goes off track.",
      "Good. I appreciate you explaining it.",
    ],
  },
  "quiet-teammate": {
    open: ["Oh. Sure. Did I do something wrong?", "OK... what about?"],
    push: [
      "I just don't have much to add.",
      "The others explain things better than I would.",
      "I'd rather not talk in front of everyone.",
    ],
    soften: [
      "I do have ideas sometimes. I just think them through afterwards.",
      "It's easier when I can write things down first.",
    ],
    agree: [
      "Maybe if we wrote ideas down first, I'd share mine.",
      "I could try saying one thing at the next retro.",
    ],
    close: ["Thanks for asking. Nobody has before.", "OK. I'll give it a try."],
  },
  "missed-agreement": {
    open: ["Is this about the retro action?", "Sure, what's up?"],
    push: [
      "I had my own work to finish first. Nobody else picked it up either.",
      "It wasn't really my action. I only said I'd look at it.",
      "We had a release that week. It wasn't realistic.",
    ],
    soften: [
      "You're right, I should have said so when I knew I couldn't do it.",
      "It slipped once the release came in.",
    ],
    agree: [
      "Let's make it smaller, and I'll do it by Friday.",
      "Can we pair on it? Then I'd get it done this week.",
    ],
    close: ["Thanks for not making a big deal of it.", "Fair enough. I'll update the board."],
  },
  "fixed-date": {
    open: ["I've got ten minutes. Is this about the date?", "Go ahead, but the date isn't moving."],
    push: [
      "We've promised this date to customers. It isn't up for discussion.",
      "Other teams manage to deliver. Why can't yours?",
      "Just add people, or work a bit harder for a few weeks.",
    ],
    soften: [
      "What could you have ready by then, if not everything?",
      "I suppose a working core is better than a broken whole.",
    ],
    agree: [
      "OK: the core flows by the date, and the rest a month later.",
      "Let's agree the must-haves together and look at them every week.",
    ],
    close: ["Thanks. Send me the list we agreed.", "Good. Keep me posted on the risks."],
  },
  "skip-retro": {
    open: [
      "Is this about the retro? We talked about it.",
      "Sure. I think I know what this is about.",
    ],
    push: [
      "We say the same things every time and nothing changes.",
      "It's an hour we could spend building.",
      "Honestly, nobody wants to go.",
    ],
    soften: [
      "If something actually changed after them, it would be different.",
      "The last good one was when we tried a new format.",
    ],
    agree: [
      "Let's try a shorter one, with one action we really do.",
      "If we look at last time's action first, I'll back it.",
    ],
    close: ["Thanks for listening instead of insisting.", "OK, let's give it one more go."],
  },
  "decides-for-team": {
    open: ["Sure. What's on your mind?", "Is this about the design review?"],
    push: [
      "Someone has to make the call. Endless debate wastes time.",
      "I've got the most experience. It's faster if I decide.",
      "The team hasn't complained to me.",
    ],
    soften: [
      "I can see it might feel as if their ideas don't count.",
      "I don't want to be the bottleneck either.",
    ],
    agree: [
      "Let's agree which decisions the team makes, and which I make.",
      "I'll bring designs to the team before I decide, starting this sprint.",
    ],
    close: [
      "Thanks for telling me. Better to hear it now.",
      "OK. Let's check how it's going in a few weeks.",
    ],
  },
};

/** "My own talk": general lines for each way the other person may react. */
export const OWN_LINES: Readonly<Record<PracticeStance, PhaseLines>> = {
  calm: {
    open: ["Sure, what did you want to talk about?", "Of course. Go ahead."],
    push: [
      "I see it a bit differently. Can you say more?",
      "I'm not sure that's the whole picture.",
    ],
    soften: [
      "That makes sense. I hadn't looked at it that way.",
      "Fair enough, that's a good point.",
    ],
    agree: [
      "That sounds reasonable. Let's try it.",
      "OK, let's agree on that and see how it goes.",
    ],
    close: ["Thanks for raising it.", "Good talk. Let's check in again soon."],
  },
  defensive: {
    open: ["What's this about? Have I done something?", "OK... is there a problem?"],
    push: [
      "That's not fair. There were good reasons for it.",
      "I'm not the only one doing that, you know.",
      "You don't know everything that was going on.",
    ],
    soften: [
      "OK, I can see how it looked from your side.",
      "Maybe I could have said something earlier.",
    ],
    agree: [
      "Fine, I'll try it your way and we'll see.",
      "OK, let's agree that, as long as it goes both ways.",
    ],
    close: ["Thanks for hearing my side.", "OK. I'm glad we talked."],
  },
  upset: {
    open: ["Is this going to be bad news?", "I've had a rough week. What is it?"],
    push: [
      "I'm doing my best and it never seems to be enough.",
      "It feels like I'm being blamed for everything.",
      "I don't think you see how hard this has been.",
    ],
    soften: ["Thanks. It helps that you asked how I see it.", "OK. I'm a bit calmer now."],
    agree: ["Alright. I can try that.", "That would actually help. Let's do it."],
    close: ["Thank you for being kind about it.", "I feel better for having talked."],
  },
  quiet: {
    open: ["Oh. OK.", "Sure."],
    push: ["I don't know.", "It's fine, really.", "Whatever you think is best."],
    soften: ["Well... maybe it is a bit hard sometimes.", "I suppose I have thought about it."],
    agree: ["Yes, I could try that.", "OK. That works."],
    close: ["Thanks.", "OK, thanks for asking."],
  },
  busy: {
    open: ["I've got five minutes. What is it?", "Quickly, please. I'm between meetings."],
    push: [
      "Can we skip to what you need from me?",
      "This could have been a message.",
      "I don't have time for this right now.",
    ],
    soften: ["OK, that's clearer. Go on.", "Fine, that's worth a minute."],
    agree: ["Fine. Do that, and let me know if it works.", "OK, agreed. Put it in writing for me."],
    close: ["Thanks, got to go.", "Good. Thanks for keeping it short."],
  },
};

/**
 * The lines for a phase: the scene's own, or for "My own talk" (and any
 * scene id without lines) the general ones for how the person reacts.
 */
export function scriptedLines(
  scene: string,
  stance: PracticeStance,
  phase: ScenePhase
): readonly string[] {
  const own = Object.prototype.hasOwnProperty.call(SCENE_LINES, scene)
    ? SCENE_LINES[scene]
    : undefined;
  return own?.[phase] ?? OWN_LINES[stance][phase];
}
