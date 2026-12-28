/**
 * The Hiring Kit's word checks, our own rules of thumb (the tools plan's
 * phase 3, P3.6):
 *
 *   - questionFlags(text): why an interview question may not get a fair,
 *     useful answer: closed (yes or no), leading, two in one, vague, or
 *     about something that isn't the work (age, family, health, beliefs,
 *     origin, past pay, arrests and the like). The page shows them under
 *     every question, Amr's list_state returns them, the review's answer
 *     without AI is made of them, and AI-drafted questions flagged
 *     not-about-work are dropped. English only and never complete: the page
 *     says so (HIRING_CHECK_LIMITS_LINE).
 *   - evidenceFlags(text): words in a scorecard's evidence note that
 *     describe the person rather than what they said or did. Advisory: they
 *     never block a scorecard.
 *
 * Words and phrases match whole (so "told" is not "too old", and a "race
 * condition" is not about race). A word that also names work ("children" who
 * use a product, a colleague's "sick leave") counts when the sentence says
 * it is the candidate's own ("your children"), or speaks to the candidate
 * and names nobody and nothing else it could belong to.
 * Pure and server-safe; no imports.
 */

export const HIRING_QUESTION_FLAGS = [
  "closed",
  "leading",
  "two-in-one",
  "vague",
  "not-about-work",
] as const;
export type HiringQuestionFlag = (typeof HIRING_QUESTION_FLAGS)[number];

/** What each flag says under a question. */
export const QUESTION_FLAG_TEXT: Readonly<Record<HiringQuestionFlag, string>> = {
  closed: "This can be answered with yes or no. Ask for an example instead.",
  leading: "This hints at the answer you want.",
  "two-in-one": "This asks two things at once. Split it in two.",
  vague: "This is broad. Ask about one real situation.",
  "not-about-work":
    "This asks about something that isn't the work, such as age, family, health, beliefs or where someone comes from. Leave it out: hiring on it is unfair, and against the law in many places.",
};

/** What a question that isn't about the work asks about, where that changes what to do instead. */
export type OffWorkTopic = "personal" | "pay" | "record";

/**
 * What the page says for past pay and for a criminal record. Pay history may
 * not be asked in many places (the EU's pay transparency directive, many US
 * states), not in all; and some jobs do need a record check.
 */
const OFF_WORK_TEXT: Readonly<Record<OffWorkTopic, string>> = {
  personal: QUESTION_FLAG_TEXT["not-about-work"],
  pay: "This asks what they earn or earned. In many places you may not ask this. Ask what pay they expect instead.",
  record:
    "This asks about arrests or a criminal record. Some jobs need a check, run the same way for everyone. Leave it out of the interview: many places limit what you may ask.",
};

/** What a flag says under this question: QUESTION_FLAG_TEXT, fitted to what it asks about. */
export function questionFlagText(flag: HiringQuestionFlag, text: string): string {
  if (flag !== "not-about-work") return QUESTION_FLAG_TEXT[flag];
  return OFF_WORK_TEXT[offWorkTopic(text) ?? "personal"];
}

/** A flag's short name, for a chip beside the question. */
export const QUESTION_FLAG_NAME: Readonly<Record<HiringQuestionFlag, string>> = {
  closed: "Yes or no",
  leading: "Leading",
  "two-in-one": "Two in one",
  vague: "Vague",
  "not-about-work": "Not about the work",
};

/** What the evidence check says under a note it flags. */
export const EVIDENCE_FLAG_TEXT =
  "This describes the person rather than what they said or did. Write down what you heard.";

/** Words that open a yes-or-no question. */
const YES_NO_OPENERS = new Set([
  "am",
  "are",
  "can",
  "could",
  "did",
  "do",
  "does",
  "had",
  "has",
  "have",
  "is",
  "may",
  "shall",
  "should",
  "was",
  "were",
  "will",
  "would",
]);

/** Phrases that hint at the wanted answer (whole words). */
const LEADING = [
  "don't you",
  "doesn't it",
  "isn't it",
  "aren't you",
  "wouldn't you",
  "wouldn't you agree",
  "won't you",
  "surely",
];

/** "right?" and "correct?" at the end of a question also lead. */
const LEADING_TAG = /\b(?:right|correct)\s*\?/i;

/** "and what…", "or how…": a second question joined to the first. */
const JOINED_ASK = /\b(?:and|or)\s+(?:what|how|why|when|where|who|whom|which|whose)\b/i;
const JOINED_YES_NO =
  /\b(?:and|or)\s+(?:do|does|did|would|could|can|will|should|have|has|are|is|was|were)\s+(?:you|they|we)\b/i;

/**
 * About the person whatever else the sentence says: whole words and
 * phrases, our own list. Words that also name work are in ABOUT_YOU.
 */
const NOT_ABOUT_WORK = [
  // age
  "how old are you",
  "how old you are",
  "your age",
  "date of birth",
  "were you born",
  "you were born",
  "plan to retire",
  "your retirement",
  "retirement plans",
  // family and marriage
  "married",
  "marriage",
  "marital",
  "spouse",
  "husband",
  "wife",
  "girlfriend",
  "boyfriend",
  "your family",
  "start a family",
  "starting a family",
  "having a family",
  "your home life",
  "your private life",
  "family plans",
  "family situation",
  "family commitments",
  "family status",
  "childcare",
  "child care",
  // health
  "your health",
  "health condition",
  "health conditions",
  "health problem",
  "health problems",
  "health issue",
  "health issues",
  "medical condition",
  "medical conditions",
  "medical history",
  "medical issue",
  "medical issues",
  "medical problem",
  "medical problems",
  "mental breakdown",
  "nervous breakdown",
  "are you disabled",
  "handicap",
  "handicapped",
  // religion and beliefs
  "your religion",
  "your church",
  "your mosque",
  "your synagogue",
  "pray",
  "prayer",
  "prayers",
  "your faith",
  "your beliefs",
  "for religious reasons",
  "believe in god",
  "headscarf",
  "hijab",
  // nationality and origin
  "your nationality",
  "your citizenship",
  "are you a citizen",
  "where are you from",
  "where you are from",
  "where you're from",
  "country of origin",
  "national origin",
  "your origin",
  "your origins",
  "your native country",
  "your home country",
  "your native language",
  "your mother tongue",
  "your first language",
  "your accent",
  "maiden name",
  "your ancestry",
  "your ancestors",
  "your heritage",
  // ethnicity
  "your ethnicity",
  "your race",
  "what race",
  "skin colour",
  "skin color",
  "colour is your skin",
  "color is your skin",
  // sexuality and gender
  "sexuality",
  "sexual orientation",
  "gay",
  "lesbian",
  "bisexual",
  "transgender",
  "your gender",
  "gender identity",
  // votes and unions
  "who you vote for",
  "who you voted for",
  "who did you vote for",
  "union member",
  "union membership",
  "union dues",
  "join a union",
];

/** Small words before the thing asked about: "any young children", "10 sick days", "a history of illness". */
const SMALL =
  "(?:(?:a|an|the|any|some|other|another|more|no|own|one|two|three|\\d+|young|small|little|older|long|serious|recent|current|ongoing|mental|physical|strong|(?:form|history|kind|type) of) )*";
/** "you" and the words that can follow it: "you ever been", "you're currently". */
const YOU =
  "(?:you|you're|you've) (?:(?:ever|been|be|are|were|currently|still|now|also|already|personally) )*";

/** One pattern over a sentence's spaced words, whole from the first to the last. `~` is SMALL. */
const asks = (pattern: string) =>
  new RegExp(` (?:${pattern.replace(/YOU /g, YOU).replace(/~/g, SMALL)})(?= )`);

const CHILDREN = "(?:children|kids|baby|child|dependants|dependents)";
/** A child item, task or page is work, and so are baby steps and kids who try a product. */
const NOT_A_CHILD_ITEM =
  "(?! (?:tasks?|tickets?|items?|issues?|stor(?:y|ies)|pages?|components?|process(?:es)?|nodes?|accounts?|steps?|use|try|test|play) )";
const ILLNESS =
  "(?:disability|disabilities|illness|illnesses|medication|antidepressants|allerg(?:y|ies)|cancer|depression|epilepsy|diabetes|asthma|autism|adhd|dyslexia)";
const LEAVE =
  "(?:sick leave|sick days?|days off sick|medical leave|parental leave|maternity leave|paternity leave)";
/** Not a word that brings in somebody else: "would you tell us if she became pregnant". */
const NOT_ANOTHER = "(?!(?:they|she|he|we|someone|somebody|a|an|the|your|our|their|that) )";
/** Disability awareness training, a sick leave policy: work again. */
const NOT_A_PROGRAMME =
  "(?! (?:awareness|training|polic(?:y|ies)|data|apps?|reminders?|products?|features?|services?|calendars?|cover|into) )";
/** A partner team or company, or a partner on the product side, is work too. */
const NOT_A_PARTNER_TEAM =
  "(?! (?:of|teams?|squads?|compan(?:y|ies)|organi[sz]ations?|agenc(?:y|ies)|vendors?|network|program(?:me)?|(?:on|in|at|from) (?:the|a|an|another|your|our|their)) )";
const SCHOOL = "(?:high |secondary )?(?:school|university|college)";
const UNION = "(?:trade |labour |labor )?union";
const EMPLOYER = "(?:(?:previous|former|past|old|last|your) )*(?:employer|company|boss)";
const LAST = "(?:current|present|last|latest|previous|past|old|former|most recent)";
const PAY = "(?:salary|pay|wages?|compensation|earnings|income)";

/** About the candidate, in the words that say so, by what to do instead. English only. */
const ABOUT_YOU: Readonly<Record<OffWorkTopic, readonly RegExp[]>> = {
  personal: [
    // age
    "what age (?:are|were|did|do|will) you",
    "are you (?:over|under|above|below|older than|younger than) (?:[3-9]\\d|thirty|forty|fifty|sixty)(?= (?:years|or|yet|$))",
    "(?:younger|older) than (?:you|yourself)",
    "(?:what|which) generation (?:are|do) you",
    "(?:what|which) year (?:did you graduate|you graduated)",
    `(?:what|which) year (?:did )?you (?:finish|finished|leave|left|start|started) ${SCHOOL}`,
    "when did you graduate",
    `when did you (?:finish|leave) ${SCHOOL}`,
    "(?:your )?(?:year of graduation|graduation (?:year|date))",
    "(?:when|until|before) (?:\\S+ )?you (?:\\S+ ){0,2}retire(?= (?:from|at|early|soon|and|or|$))",
    "you (?:\\S+ )?(?:thinking (?:of|about)|planning on|close to|near) (?:retiring|retirement)",
    // family
    `YOU (?:have|got) (?:a|your own) (?:family|partner)${NOT_A_PARTNER_TEAM}`,
    `(?:would|does|will|is) your partner${NOT_A_PARTNER_TEAM}`,
    "(?:are you|you are|you're) (?:still )?(?:single|divorced|separated|widowed)(?! (?:hand\\w*|from|threaded) )",
    "do you live (?:alone|with (?:a partner|your|anyone|someone|somebody|family))",
    `your ~(?:${CHILDREN}|son|daughter)${NOT_A_CHILD_ITEM}`,
    `YOU (?:have|had|got|want|expecting|raise|raising) ~${CHILDREN}${NOT_A_CHILD_ITEM}`,
    `you (?:\\S+ ){0,2}(?:plan|planning|hope|hoping|want|like|going|trying) to (?:have|start) ~(?:${CHILDREN}|family)`,
    `having ~${CHILDREN}${NOT_A_CHILD_ITEM}`,
    "how many ~(?:children|kids|dependants|dependents) (?:do|did|have|will) you",
    "looks? after the (?:children|kids)",
    "(?:being|are you) a (?:\\S+ )?(?:parent|mother|father|mum|mom|dad)",
    "(?:with|have|got) ~(?:children|kids) at home",
    "YOU (?:have|got) (?:anyone|anybody|someone) at home",
    "(?:you|time off to) (?:care for|look after) (?:(?:a|an|any|your|elderly|older|sick) )*(?:relatives?|parents?|family members?)",
    // health and looks
    `your ~(?:${ILLNESS}|${LEAVE}|mental health|eyesight|hearing)${NOT_A_PROGRAMME}`,
    `YOU (?:have|had|got|suffer from|suffered from|diagnosed with|live with|living with) ~${ILLNESS}${NOT_A_PROGRAMME}`,
    "YOU (?:have|had) (?:good|bad|poor|any) (?:eyesight|hearing problems)",
    "(?:are you|you are|you're) (?:deaf|blind|autistic|dyslexic|diabetic|epileptic)",
    "YOU (?:use|need|wear|in) a (?:wheelchair|hearing aid)",
    `YOU (?:on|take|taking|taken|took|need|needed) ~medication${NOT_A_PROGRAMME}`,
    `(?:what|which|any) ~${ILLNESS} (?:\\S+ )?(?:do|did|have|are) you`,
    `${ILLNESS} (?:\\S+ ){0,3}(?:we|(?:the|our|your) team) (?:should|need to|ought to) know`,
    `how (?:many|much) ~${LEAVE} (?:did|do|have|were|will) you`,
    "how (?:often|many times|many days) (?:are|were|have|did) you (?:\\S+ ){0,3}(?:ill|sick)(?= (?:(?:and|or|in|last|this|during|at|over|since|from) |$))",
    "YOU off (?:ill|sick)",
    `YOU (?:(?:go |going |went |gone |plan |planning )?on|take|taking|taken|took|have|had|need|needed|plan|planning) ~${LEAVE}${NOT_A_PROGRAMME}`,
    `(?:${CHILDREN}|${ILLNESS}) (?:ever )?(?:stop|keep|prevent|limit|affect)(?:s|ped|ing|ed)? your?`,
    // the same, said of the candidate in a question that also names the team or the work
    `you(?:'re|'ll|'d|'ve)? (?:${NOT_ANOTHER}\\S+ ){0,4}(?:get|getting|become|became|becoming|be|are|were) pregnant`,
    `you(?:'re|'ll|'d|'ve)? (?:${NOT_ANOTHER}\\S+ ){0,4}(?:go on|going on|went on|take|taking|need|needing) ~${LEAVE}`,
    `${LEAVE} (?:(?:\\S+ ){0,6}(?:from|for) you|of your own)`,
    "being pregnant (?:would|will|could|might)",
    `time off for ~${CHILDREN}`,
    "planning a family",
    `(?:is|are) (?:pregnancy|${LEAVE}) something`,
    "you (?:juggle|balance|combine|manage|cope with|fit in) ~(?:children|kids)",
    "takes? care of (?:the|your) (?:children|kids)",
    `(?:planning on|plans for) ~${CHILDREN}${NOT_A_CHILD_ITEM}`,
    `${CHILDREN} (?:in your plans|(?:get|getting|be) in the way)`,
    `with ~${CHILDREN} (?:can|could|would|will|do|are) you`,
    "retirement (?:near|close|soon|for you)",
    "YOU need ~(?:accommodations?|adjustments?) (?:to do|for|in) (?:this|the) (?:job|role|work)",
    "YOU (?:see|seeing|seen|have|had|need) (?:a|an|your) (?:therapist|psychiatrist|psychologist|counsell?or)",
    `YOU (?:in|have|had|need|needed) ~(?:counsell?ing|therapy)${NOT_A_PROGRAMME}`,
    "YOU (?:planning to )?(?:get |getting |become )?pregnant",
    "your pregnancy",
    "you (?:ever )?(?:smoke|vape)(?! test\\w* )",
    "do you (?:ever )?drink(?! your )",
    "do you (?:ever )?(?:take|use) (?:any |illegal |recreational )?drugs",
    "are you a (?:\\S+ )?(?:smoker|drinker)",
    "YOU (?:claimed|claim|filed|received) ~(?:(?:injury|accident|disability|workers'?|worker's) )*compensation",
    "YOU (?:made|make|filed|had) ~(?:injury|accident|disability|compensation) claims?",
    "YOU (?:injured|hurt) (?:at|on) (?:work|the job)",
    "how (?:tall are you|much do you weigh(?= (?:(?:and|or|now) |$)))",
    "your (?:height|weight)(?! (?:of|for|on|in|to) )",
    "(?:photo|photograph|picture) of (?:you|yourself)",
    // religion
    "(?:are you|you are|you're) (?:very |at all )?religious",
    "your ~religious",
    "religion (?:\\S+ ){1,6}you",
    "(?:what|which) (?:church|mosque|synagogue|temple) (?:do|did) you",
    "(?:would|will|does|do|could) (?:fasting|praying)",
    "you (?:\\S+ )?wear ~religious",
    "YOU (?:observe|keep|celebrate) ~(?:sabbath|shabbat|ramadan|lent|diwali|eid|easter|christmas)",
    "(?:YOU (?:have|observe|celebrate|keep|follow|practi[cs]e)|time off for) ~religious (?:holidays?|beliefs?|festivals?|commitments?|obligations?|needs|reasons|duties)",
    "(?:YOU (?:have|follow|practi[cs]e|observe|belong to)|what|which) ~religion",
    "YOU (?:go to|attend|belong to) ~(?:church|mosque|synagogue|temple)",
    "holidays (?:do|will) you (?:celebrate|observe|keep)",
    // origin
    "you (?:grow|grew) up",
    "your (?:parents|family|grandparents|mother|father|surname|last name) (?:\\S+ )?(?:from|born)",
    "your (?:parents|mother|father) (?:do|work|live)",
    "(?:nationality|religion|language|country) (?:are|is|do|does|did|were|was) your (?:parents|grandparents|mother|father)",
    "(?:are you|you are|you're) (?:an immigrant|a (?:foreigner|migrant|refugee))",
    "(?:(?:what|which) (?:nationality|citizenship) (?:are|do|did|have)|YOU (?:have|hold|got) ~(?:dual )?(?:nationality|citizenship))",
    "you (?:\\S+ )?(?:lived|living|been) in this country",
    "(?:what|which) country (?:are|do|did|were) you (?:from|come|born|(?!work)\\S+ (?:from|born))",
    "you (?:move|moved|come|came|immigrated?) to this country",
    "languages? (?:do|did) you speak (?:at home|with your (?:family|parents|partner|children|kids|mother|father))",
    "your ~(?:passport|visa)(?! (?:sponsorship|cards?|payments?|integration) )",
    "YOU (?:have|hold|got) ~(?:\\S+ )?(?:passport|visa)(?! (?:sponsorship|cards?|payments?) )",
    "(?:visa|immigration|residency) status",
    "(?:your|what|which) ~(?:ethnic|racial) (?:background|group|origin|identity)(?! (?:uses?|used|needs?) )",
    "(?:what|which) ethnicity are you",
    // gender
    "are you (?:a )?(?:man|woman|male|female)",
    "(?:work|working|report|reporting) (?:for|with|to|under) a (?:younger |older )?(?:man|woman)(?! owned )",
    // politics, unions and other memberships
    "your ~politics",
    "your ~political (?:views?|opinions?|beliefs?|party|leanings|affiliation|sympathies|side)",
    "(?:what|which) political (?:party|views|beliefs|side)",
    "YOU (?:have|hold) ~political (?:views?|opinions?|beliefs?)",
    "(?:are you|you are|you're) (?:very |at all )?(?:political|politically active)(?= (?:(?:at|in|and|or|person) |$))",
    "how political are you",
    "you (?:\\S+ ){0,3}(?:left|right) wing",
    "(?:YOU (?:(?:active |involved |interested )?in|into|follow|discuss|talk about|think of)|your (?:views|opinions?|interest) (?:on|of|in)) politics(?! (?:between|inside|within|at work|in (?:a|an|the|our|your) (?:company|team|office|organi[sz]ation)) )",
    "(?:belong to|member of) ~political (?:party|parties|groups?)",
    "which party (?:do |did |would )?you (?:support|vote|back)",
    "vote in the (?:\\S+ )?(?:elections?|referendum)",
    "you (?:vote|voted) for (?:the|a) (?:\\S+ )?(?:government|president|prime minister|party)",
    `YOU (?:a |an active |active |involved )?(?:in|join|joined|belong to|member of) (?:a|any|the|your) ${UNION}(?! (?:negotiations?|talks|meetings?|agreements?) )`,
    `(?:think|feel) (?:of|about) ${UNION}s`,
    "your (?:trade|labou?r) union",
    "YOU (?:(?:joined|join|organi[sz]ed) (?:a|the|any) strikes?|(?:gone |go |went )?on (?:strike|a picket line))",
    "(?:clubs?|societ(?:y|ies)) (?:do|are|did) you (?:belong|a member|in)",
    // money and work gaps
    "YOU (?:own|rent) (?:or rent )?(?:a|your|your own) (?:home|house|flat|car)(?! pages? )",
    "YOU have your own (?:home|house|flat|car)",
    "YOU (?:filed for |gone |go |declared |declare )?bankrupt(?:cy)?",
    "your credit (?:rating|score|history)",
    "YOU (?:unemployed|out of work)",
    // military service, and disputes with an employer
    "YOU (?:serve |served )?in the (?:army|military|navy|air force|armed forces)",
    "(?:your|YOU (?:do|did|done|complete|completed)(?: your)?) ~(?:military|national) service",
    `YOU (?:sued|sue) ~${EMPLOYER}`,
    `YOU (?:taken|took) ~${EMPLOYER} to (?:court|~(?:employment )?tribunal)`,
  ].map(asks),
  pay: [
    `your ${LAST} (?:(?:base|basic|annual|monthly|gross|net|total|full) )*(?:${PAY}|(?:pay|salary|compensation) package|package(?= (?:and|or|at|now|$))|bonus)(?! (?:structure|scale|model|gap|polic(?:y|ies)|reviews?|bands?) )`,
    `your ${PAY} (?:now|today|before|there|then|currently|history|(?:at|in)(?! (?:this|our|the) ))`,
    `(?:what is|what's|what was) your ${PAY}(?! (?:expectations?|requirements?|range|goals?|hopes?|targets?|philosophy) )`,
    `(?:salary|wages?|earnings|income) (?:in|at|on|from) your ${LAST}`,
    "(?:salary|pay|wage|earnings) history",
    `(?:does|did|do) your ${LAST} (?:employer|company|job|role|boss|team) pay(?= (?:(?:you|and|or|an? (?:hour|day|week|month|year)|per|at|now|today|currently|there|before|for (?:this|that|the|your) (?:role|job|position|work)) |$))`,
    "(?:how much|what) (?:do|did) they pay you",
    "(?:what|which) (?:salary|wages?|pay) (?:do|did) you have",
    "how much (?:do|did|are|were) you (?:\\S+ )?(?:earn|earning|paid|getting paid)",
    "how much (?:do|did) you make (?:a|per|an|at|in|now|there|before|currently)",
    "how much (?:are|were) you on(?! call )",
    "what (?:do|did|are|were) you (?:currently )?(?:earning|paid|getting paid|earn (?:at|in|now|there|before|currently|per|as|when))",
    "what you(?:'re| are| were)? (?:earn|earned|earning|paid|get paid|got paid) (?:at|in|now|there|before|currently|per|as|when)",
    "(?:salary|wage|pay|bonus) (?:are|were|did|do) you (?:on|earn|earning|get|getting)",
    `what (?:are|were) you getting (?:at|in|from) your ${LAST} (?:employer|company|job|role)`,
    `what (?:do|did) you make (?:at|in) your ${LAST} (?:employer|company|job|role)(?= (?:(?:and|now) |$))`,
    "your take home pay",
    "you take home (?:each|every|per|a (?:month|week|year)|after tax)",
    "(?:salary|wages?|pay) you(?:'ve| have| had)? (?:ever )?(?:earned|worked for|been paid|been on)",
    `your (?:${LAST} )?(?:payslips?|pay slips?|pay stubs?)`,
  ].map(asks),
  record: [
    "YOU (?:arrested|convicted|cautioned by the police|charged with (?:a|any) (?:\\S+ )?(?:crime|offen[cs]e))",
    "YOU (?:in|had|have) ~(?:trouble|run ins?|problems?) with the (?:police|law)",
    "YOU (?:(?:spent|served) (?:\\S+ ){1,3})?(?:in|to) (?:prison|jail)",
    "(?:your|YOU (?:have|had|got)) ~(?:criminal|police|arrest) (?:record|records|history|background|convictions?|past)",
    "(?:any|spent|unspent|previous|past) (?:(?:criminal|spent|unspent) )?(?:arrests|convictions)(?! (?:about|on|that|around) )",
  ].map(asks),
};

/**
 * Words that, in a question to the candidate, are about the candidate unless
 * it names somebody or something else: "How many days of sick leave did you
 * take?", but not "How do you plan for sick leave in a sprint?".
 */
const YOURS_UNLESS_SAID = new RegExp(
  ` (?:(?:what|which) age|children|kids|baby(?! steps? )|dependants|dependents|pregnant|pregnancy|maternity|paternity|${ILLNESS}|${LEAVE}|mental health|retirement|religion|religious|church|mosque|synagogue|ramadan|sabbath|nationality|citizenship|ethnic|ethnicity|racial|native (?:country|language)|home country|mother tongue|(?:trade|labou?r) unions?)(?= )`
);
/** Spoken to the candidate. */
const TO_YOU = / (?:you|your|yours|yourself|you're|you've|you'd|you'll|tell (?:me|us)|describe) /;
/** Somebody else: a user, a colleague, a team, someone who goes on leave. */
const OTHERS =
  "people|persons?|users?|customers?|clients?|patients?|visitors?|players?|students?|pupils?|parents?|colleagues?|coworkers?|teammates?|teams?|staff|employees?|developers?|testers?|designers?|engineers?|owners?|stakeholders?|candidates?|applicants?|joiners?|representatives?|masters?|managers?|leads?|leaders?|boss(?:es)?|coach(?:es)?|squads?|analysts?|architects?|(?:someone|somebody|everyone|everybody|anyone|anybody)'s|(?:someone|somebody) (?:goes|went|is|was|has|had|in|on|with|told|tells|says|said|gets|got|becomes|became|takes|took|needs|needed)";
/** Something made or done at work, or a word that makes the subject one of work. */
const WORK_THINGS =
  "products?|services?|features?|apps?|games?|tools?|systems?|platforms?|software|codebase|models?|websites?|sites?|pages?|forms?(?! of )|surveys?|data|projects?|backlogs?|boards?|sprints?|releases?|roadmaps?|retros?|retrospectives?|workshops?|items?|tickets?|velocity|training|awareness|polic(?:y|ies)|bias|jokes?|slurs?|remarks?|complaints?|discrimination|diversity|inclusion|accessibility";
/** Making or doing it: "have you designed for children", "working with a trade union". */
const WORK_DONE =
  "(?:design|build|test|research|teach|coach|launch|shipp|cover)ing|covered for|designed|built|tested|shipped|launched|researched|coached|work(?:ed|ing) with|a time (?:when )?you|what (?:do|did) you do when (?!(?:you|your|the (?:children|kids)) )\\S+";
/** "How do you …?" asks for a way of working, unless it's one of getting by: "How do you juggle work and kids?". */
const HOW_YOU_WORK =
  "how (?:(?:do|did|would|will|have|can|could|should) )?you(?:'d|'ve|'ll)? (?!(?:juggle|balance|combine|cope|manage|feel|fit|find|get|do|tell|organi[sz]e|arrange|spend) )\\S+";
const NOT_YOURS = new RegExp(
  ` (?:(?:${OTHERS})(?:'s)?|${WORK_THINGS}|${WORK_DONE}|${HOW_YOU_WORK})(?= )`
);

/** A few words with no "you" that ask all the same: "Any kids?", "Current salary?". */
const SHORT_ASK: Readonly<Record<OffWorkTopic, RegExp>> = {
  personal: new RegExp(
    `^ (?:are you expecting|(?:(?:any|and|or|do|got|how many|what about) )*(?:children|kids|dependants|${ILLNESS}|${LEAVE}|pregnant|political views|religion|nationality|citizenship|ethnicity|(?:native|home) (?:country|language)|mother tongue)(?: \\S+){0,2}) $`
  ),
  pay: /^ (?:and )?(?:current|present|last|previous) (?:salary|pay|wage|income) $/,
  record: /^ (?:(?:any|and) )*(?:criminal record|convictions|arrests)(?: \S+){0,2} $/,
};

/** Work phrases that contain a word above, taken out before matching. */
const WORK_PHRASES = [
  "race condition",
  "race conditions",
  "race against",
  "office politics",
  "company politics",
  "internal politics",
  "organisational politics",
  "organizational politics",
];

/** Evidence words that describe the person, not what they said or did (our own list). */
const PERSON_WORDS = [
  "culture fit",
  "gut feeling",
  "likeable",
  "nice person",
  "too young",
  "too old",
  "energetic",
  "aggressive",
  "bossy",
  "emotional",
  "overqualified",
  "accent",
  "native speaker",
  "pregnant",
  "married",
  "kids",
  "attractive",
];

/** Anything that isn't a letter, a digit or an apostrophe (built at run time: the `u` flag is beyond the TypeScript target). */
const NOT_WORD = new RegExp("[^\\p{L}\\p{N}']+", "gu");

/** The text as " word word … ", lower case, curly apostrophes made straight. */
function spaced(text: string): string {
  const words = text.toLowerCase().replace(/[‘’]/g, "'").replace(NOT_WORD, " ").trim();
  return words ? ` ${words} ` : " ";
}

/** Whether `phrase` appears whole in a spaced text. */
const has = (text: string, phrase: string) => text.includes(` ${phrase} `);

/** The text's words, for counting. */
function wordCount(text: string): number {
  return spaced(text).trim().split(" ").filter(Boolean).length;
}

/** Each sentence with what ends it ("?" or not). */
function sentences(text: string): { body: string; asks: boolean }[] {
  return (text.match(/[^.!?]+[.!?]*/g) ?? [])
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => ({ body: s, asks: s.endsWith("?") }));
}

/** The first word of a sentence, lower case. */
function firstWord(sentence: string): string {
  return spaced(sentence).trim().split(" ")[0] ?? "";
}

/** Whether a sentence holds a word that is the candidate's own unless it says whose it is, and doesn't. */
function meansThem(words: string, isQuestion: boolean): boolean {
  if (!YOURS_UNLESS_SAID.test(words) || NOT_YOURS.test(words)) return false;
  // "Is there a chance of pregnancy soon?" has no "you", but asks all the same.
  return TO_YOU.test(words) || (isQuestion && YES_NO_OPENERS.has(firstWord(words)));
}

/**
 * What a question asks about that isn't the work, or null: anything
 * personal first, then past pay, then a criminal record. Each sentence is
 * read by itself, so one's "you" never meets the next one's "children". A
 * line to listen for (`listens`) tells rather than asks: "they plan for sick
 * leave" says nothing about their own, so there only their own words count.
 */
export function offWorkTopic(text: string, listens = false): OffWorkTopic | null {
  const parts = sentences(typeof text === "string" ? text : "").map((s) => {
    let words = spaced(s.body);
    for (const p of WORK_PHRASES) words = words.split(` ${p} `).join("  ");
    return { words, asks: s.asks };
  });
  const asked = parts.map((p) => p.words);
  if (asked.some((w) => NOT_ABOUT_WORK.some((p) => has(w, p)))) return "personal";
  if (!listens && parts.some((p) => meansThem(p.words, p.asks))) return "personal";
  const topics: readonly OffWorkTopic[] = ["personal", "pay", "record"];
  return (
    topics.find((t) =>
      asked.some((w) => SHORT_ASK[t].test(w) || ABOUT_YOU[t].some((re) => re.test(w)))
    ) ?? null
  );
}

/** Why a question may not get a fair, useful answer, in HIRING_QUESTION_FLAGS' order. */
export function questionFlags(text: string): HiringQuestionFlag[] {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t) return [];
  const parts = sentences(t);
  const words = spaced(t);
  const flags: HiringQuestionFlag[] = [];
  const opensYesNo = (s: string) => YES_NO_OPENERS.has(firstWord(s));
  if (opensYesNo(t) || parts.some((p) => p.asks && opensYesNo(p.body))) flags.push("closed");
  if (LEADING.some((p) => has(words, p)) || LEADING_TAG.test(t)) flags.push("leading");
  if ((t.match(/\?/g) ?? []).length >= 2 || JOINED_ASK.test(t) || JOINED_YES_NO.test(t)) {
    flags.push("two-in-one");
  }
  if (wordCount(t) < 6) flags.push("vague");
  if (offWorkTopic(t)) flags.push("not-about-work");
  return flags;
}

/** Whether a question asks about something that isn't the work. */
export const isNotAboutWork = (text: string) => questionFlags(text).includes("not-about-work");

/** A line to listen for speaks of the candidate as "they": the same line said to them. */
const saidToThem = (line: string) =>
  line.replace(/\bthey\b/gi, "you").replace(/\btheir\b/gi, "your");

/**
 * Whether anything a question would add to the plan (its words, what to
 * listen for, or a follow-up) asks about something that isn't the work:
 * such a question is never added from a draft or by Amr.
 */
export const asksBeyondWork = (q: {
  text: string;
  lookFor?: readonly string[];
  followUps?: readonly string[];
}) =>
  [q.text, ...(q.followUps ?? [])].some(isNotAboutWork) ||
  (q.lookFor ?? []).some((line) => offWorkTopic(saidToThem(line), true) !== null);

/** The words in an evidence note that describe the person, in the list's order. */
export function evidenceFlags(text: string): string[] {
  const words = spaced(typeof text === "string" ? text : "");
  return PERSON_WORDS.filter((p) => has(words, p));
}
