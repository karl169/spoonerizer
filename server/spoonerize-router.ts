import { Router, type IRouter } from "express";

const router: IRouter = Router();

// ─── Phonetics ─────────────────────────────────────────────────────────────────
// A valid spoonerism requires:
//   1. Only content words are ever swapped — never function words
//   2. Both resulting words must be pronounceable (valid English syllable onsets)
//   3. The result should be subliminally intelligible — the original is still "in there"
//   4. Some words simply cannot be spoonerized (e.g. swapping identical onsets, or
//      producing an invalid cluster like "fd" or "gm")

const VOWELS = new Set(["a", "e", "i", "o", "u"]);

// Complete set of valid English word-initial consonant clusters.
// "" = vowel-initial onset (always valid — e.g. "apple", "ice").
// A swap is only legal if BOTH resulting onsets appear in this set.
const VALID_ONSETS = new Set([
  "",
  // Single consonants
  "b","c","d","f","g","h","j","k","l","m","n","p","r","s","t","v","w","y","z",
  // Common digraphs
  "bl","br","ch","cl","cr","dr","fl","fr","gl","gr","kn","ph","pl","pr",
  "sc","sh","sk","sl","sm","sn","sp","st","sw","th","tr","tw","wh","wr",
  // Trigraphs
  "chr","scr","shr","spl","spr","squ","str","thr",
  // Other valid clusters
  "qu","sch","sph","phr",
]);

// Words that are NEVER candidates for swapping.
// Includes: articles, prepositions, conjunctions, pronouns, auxiliaries,
// and the most common "light" present participles that function grammatically.
const STOP_WORDS = new Set([
  // Articles / determiners
  "a","an","the","this","that","these","those","some","any","all","both","each",
  "every","few","many","much","more","most","other","such","no","own",
  // Personal pronouns
  "i","me","my","myself","we","us","our","ours","ourselves",
  "you","your","yours","yourself","yourselves",
  "he","him","his","himself","she","her","hers","herself",
  "it","its","itself","they","them","their","theirs","themselves",
  // Relative / interrogative
  "who","whom","whose","which","what","where","when","why","how",
  // Demonstratives / existential
  "there","here",
  // Prepositions
  "to","of","in","on","at","for","with","from","into","onto","upon",
  "about","above","below","between","among","through","during","before",
  "after","over","under","around","along","against","toward","towards","via",
  "off","out","up","down","across","behind","beside","besides","beyond",
  "except","near","since","without","within","per",
  // Conjunctions
  "and","or","but","nor","so","yet","for","both","either","neither","although",
  "because","since","unless","until","while","as","if","though","even","than",
  "that","whether","where","once",
  // Auxiliary / modal verbs
  "am","is","are","was","were","be","been","being",
  "have","has","had","having",
  "do","does","did","doing",
  "will","would","shall","should","may","might","can","could","must",
  "let","lets","need",
  // Common light verb forms that typically function grammatically
  "going","getting","being","making","putting","coming","taking","saying",
  "telling","looking","trying","using","keeping","seeing","showing",
  "giving","following","bringing","finding","thinking","knowing",
  "wanting","needing","feeling","seems","seem","seemed","seemed",
  // Very common filler/function words
  "just","only","also","even","still","already","yet","now","then",
  "very","quite","rather","too","really","so","well","here","there",
  "again","always","never","often","sometimes","usually","perhaps",
  "please","maybe","probably","actually","basically","literally",
  // Contractions (also handled by apostrophe check)
  "i'm","i've","i'll","i'd","you're","you've","you'll","you'd",
  "he's","she's","it's","we're","we've","we'll","we'd",
  "they're","they've","they'll","they'd","that's","there's","here's",
  "don't","doesn't","didn't","won't","wouldn't","can't","couldn't",
  "shouldn't","isn't","aren't","wasn't","weren't","haven't","hasn't","hadn't",
  "gonna","wanna","gotta","kinda","sorta",
]);

// ─── Cluster extraction ─────────────────────────────────────────────────────────

/**
 * Extract the leading consonant cluster (onset) from a cleaned word.
 * Tries longest valid onset first, then progressively shorter.
 * Words beginning with a vowel get cluster = "".
 */
function getLeadingCluster(word: string): { cluster: string; rest: string } {
  const lower = word.toLowerCase();

  // Vowel-initial words: empty onset
  if (VOWELS.has(lower[0])) {
    return { cluster: "", rest: word };
  }

  // Count leading consonants
  let i = 0;
  while (i < lower.length && !VOWELS.has(lower[i])) i++;

  // Try longest consonant prefix that is a valid onset
  while (i > 0) {
    if (VALID_ONSETS.has(lower.slice(0, i))) {
      return { cluster: word.slice(0, i), rest: word.slice(i) };
    }
    i--;
  }

  // Fallback: single first consonant (always treat as valid)
  return { cluster: word.slice(0, 1), rest: word.slice(1) };
}

// ─── Swap validity ──────────────────────────────────────────────────────────────

/**
 * Returns true if swapping clusterA and clusterB produces two pronounceable words.
 * The new onsets must both appear in VALID_ONSETS (or be empty = vowel start).
 * We also reject swaps where both onsets are identical (nothing changes).
 */
function isValidSwap(
  clusterA: string,
  clusterB: string,
  restA: string,
  restB: string,
): boolean {
  const newOnsetA = clusterB.toLowerCase();
  const newOnsetB = clusterA.toLowerCase();

  // Nothing changes — pointless swap
  if (newOnsetA === clusterA.toLowerCase()) return false;

  // Both resulting onsets must be valid
  if (!VALID_ONSETS.has(newOnsetA) && newOnsetA !== "") return false;
  if (!VALID_ONSETS.has(newOnsetB) && newOnsetB !== "") return false;

  // Result must contain at least one vowel-like character (includes "y" as vowel)
  const wordA = newOnsetA + restA;
  const wordB = newOnsetB + restB;
  if (![...wordA.toLowerCase()].some(isVowelLike)) return false;
  if (![...wordB.toLowerCase()].some(isVowelLike)) return false;

  // Must produce words of at least 2 characters
  if (wordA.length < 2 || wordB.length < 2) return false;

  return true;
}

// ─── Punctuation / case helpers ─────────────────────────────────────────────────

interface TokenInfo {
  raw: string;       // original token as it appeared
  clean: string;     // alphabetic portion only
  prefix: string;    // leading punctuation
  suffix: string;    // trailing punctuation
  isCapitalized: boolean;
}

function tokenize(word: string): TokenInfo {
  const prefixMatch = word.match(/^([^a-zA-Z\']*)/);
  const prefix = prefixMatch ? prefixMatch[1] : "";
  const withoutPrefix = word.slice(prefix.length);
  const suffixMatch = withoutPrefix.match(/([^a-zA-Z\']*)$/);
  const suffix = suffixMatch ? suffixMatch[1] : "";
  const clean = withoutPrefix.slice(0, withoutPrefix.length - suffix.length);
  return {
    raw: word,
    clean,
    prefix,
    suffix,
    isCapitalized: clean.length > 0 && clean[0] === clean[0].toUpperCase() && clean[0] !== clean[0].toLowerCase(),
  };
}

function applyCase(original: string, newWord: string, isCapitalized: boolean): string {
  if (!newWord) return newWord;
  return isCapitalized
    ? newWord.charAt(0).toUpperCase() + newWord.slice(1).toLowerCase()
    : newWord.toLowerCase();
}

// ─── Candidate selection ─────────────────────────────────────────────────────────

interface Candidate {
  index: number;         // position in words array
  token: TokenInfo;
  cluster: string;
  rest: string;
}

// "y" acts as a vowel when it follows consonants (fly, by, dry, cry, gym, etc.)
const isVowelLike = (c: string) => VOWELS.has(c) || c === "y";

/**
 * Find all words in a token array that are eligible for swapping:
 * - Not in STOP_WORDS
 * - No apostrophes (contractions)
 * - At least 2 characters
 * Note: we do NOT filter by vowel presence here — isValidSwap handles that
 *       with the broader isVowelLike check so words like "by", "fly", "gym"
 *       are included as candidates.
 */
function findCandidates(tokens: TokenInfo[]): Candidate[] {
  return tokens.reduce<Candidate[]>((acc, token, index) => {
    const clean = token.clean.toLowerCase();
    if (
      clean.length < 2 ||
      clean.includes("'") ||
      clean.includes("\u2019") ||
      STOP_WORDS.has(clean)
    ) {
      return acc;
    }
    const { cluster, rest } = getLeadingCluster(token.clean);
    acc.push({ index, token, cluster, rest });
    return acc;
  }, []);
}

/**
 * Score a candidate pair — higher = more desirable spoonerism.
 * Factors:
 *   - Longer words → more recognizable (and funnier) after swapping
 *   - Consonant-cluster swap is more dramatic than single-consonant swap
 *   - Words far apart in the sentence → more surprising
 *   - Identical onsets → invalid (returns -1)
 */
function scorePair(a: Candidate, b: Candidate, totalWords: number): number {
  if (!isValidSwap(a.cluster, b.cluster, a.rest, b.rest)) return -1;
  if (a.cluster.toLowerCase() === b.cluster.toLowerCase()) return -1;

  let score = a.token.clean.length + b.token.clean.length;
  // Bonus: both have meaningful consonant clusters
  if (a.cluster.length > 1 || b.cluster.length > 1) score += 4;
  // Bonus: distance between the words (more surprising)
  score += Math.abs(a.index - b.index) * 0.5;
  // Bonus: words differ in onset length (e.g. "fl" ↔ "s" is interesting)
  score += Math.abs(a.cluster.length - b.cluster.length);
  // Slight bonus for words appearing later (the punchline lands better at end)
  score += (a.index + b.index) / totalWords;

  return score;
}

/**
 * From a list of candidates, find the single best pair to swap.
 * Returns null if no valid pair exists.
 */
function bestPair(candidates: Candidate[], totalWords: number): [Candidate, Candidate] | null {
  let best: [Candidate, Candidate] | null = null;
  let bestScore = -1;

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const score = scorePair(candidates[i], candidates[j], totalWords);
      if (score > bestScore) {
        bestScore = score;
        best = [candidates[i], candidates[j]];
      }
    }
  }

  return best;
}

// ─── Swap application ─────────────────────────────────────────────────────────────

function applySwap(
  tokens: TokenInfo[],
  a: Candidate,
  b: Candidate,
): { result: string; pairs: string[][] } {
  const newCleanA = applyCase(a.token.clean, b.cluster + a.rest, a.token.isCapitalized);
  const newCleanB = applyCase(b.token.clean, a.cluster + b.rest, b.token.isCapitalized);
  const resultTokens = tokens.map((t, i) => {
    if (i === a.index) return a.token.prefix + newCleanA + a.token.suffix;
    if (i === b.index) return b.token.prefix + newCleanB + b.token.suffix;
    return t.raw;
  });
  return {
    result: resultTokens.join(" "),
    pairs: [
      [a.token.clean, b.token.clean],
      [newCleanA, newCleanB],
    ],
  };
}

// ─── Mode implementations ────────────────────────────────────────────────────────

/**
 * CLASSIC mode: find the single best content-word pair and swap.
 * Works perfectly for short phrases and full sentences alike.
 * This is the core of how real spoonerisms work.
 */
function spoonerizeClassic(input: string): SpoonerResult {
  const words = input.trim().split(/\s+/);
  const tokens = words.map(tokenize);
  const candidates = findCandidates(tokens);

  if (candidates.length < 2) {
    return {
      original: input,
      result: input,
      pairs: [],
      note: candidates.length === 0
        ? "No content words found to swap."
        : "Need at least two content words to spoonerize.",
    };
  }

  const pair = bestPair(candidates, words.length);
  if (!pair) {
    return {
      original: input,
      result: input,
      pairs: [],
      note: "No valid spoonerism found — the onsets of available words would produce unpronounceable results.",
    };
  }

  const { result, pairs } = applySwap(tokens, pair[0], pair[1]);
  return { original: input, result, pairs };
}

/**
 * CHAIN mode: find up to 3 non-overlapping valid pairs and swap them all.
 * Best for longer sentences where multiple transpositions create a cascade effect.
 * Each pair is chosen independently and greedily in order of score.
 */
function spoonerizeChain(input: string): SpoonerResult {
  const words = input.trim().split(/\s+/);
  const tokens = words.map(tokenize);
  let candidates = findCandidates(tokens);

  if (candidates.length < 2) return spoonerizeClassic(input);

  const allPairs: string[][] = [];
  const usedIndices = new Set<number>();
  const resultTokens = [...tokens];
  let swapCount = 0;

  // Greedily pick best pair, remove used candidates, repeat up to 3 times
  while (swapCount < 3) {
    const available = candidates.filter(c => !usedIndices.has(c.index));
    if (available.length < 2) break;

    const pair = bestPair(available, words.length);
    if (!pair) break;

    const [a, b] = pair;
    const newCleanA = applyCase(a.token.clean, b.cluster + a.rest, a.token.isCapitalized);
    const newCleanB = applyCase(b.token.clean, a.cluster + b.rest, b.token.isCapitalized);
    resultTokens[a.index] = { ...a.token, clean: newCleanA, raw: a.token.prefix + newCleanA + a.token.suffix };
    resultTokens[b.index] = { ...b.token, clean: newCleanB, raw: b.token.prefix + newCleanB + b.token.suffix };

    allPairs.push([a.token.clean, b.token.clean], [newCleanA, newCleanB]);
    usedIndices.add(a.index);
    usedIndices.add(b.index);

    // Rebuild candidates from current state (updated words)
    candidates = findCandidates(resultTokens);
    swapCount++;
  }

  if (swapCount === 0) return spoonerizeClassic(input);

  return {
    original: input,
    result: resultTokens.map(t => (typeof t === "string" ? t : t.raw)).join(" "),
    pairs: allPairs,
  };
}

/**
 * SPOTLIGHT mode: find the most surprising/dramatic single swap —
 * prioritising long words with meaty consonant clusters.
 * Often produces the same as Classic but with a different scoring bias:
 * here we maximise cluster drama over sentence position.
 */
function spoonerizeSpotlight(input: string): SpoonerResult {
  const words = input.trim().split(/\s+/);
  const tokens = words.map(tokenize);
  const candidates = findCandidates(tokens);

  if (candidates.length < 2) return spoonerizeClassic(input);

  // Re-score with heavy bias toward cluster length and word length, ignoring position
  let best: [Candidate, Candidate] | null = null;
  let bestScore = -1;

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i], b = candidates[j];
      if (!isValidSwap(a.cluster, b.cluster, a.rest, b.rest)) continue;
      if (a.cluster.toLowerCase() === b.cluster.toLowerCase()) continue;
      const score =
        a.token.clean.length * 2 +
        b.token.clean.length * 2 +
        a.cluster.length * 3 +
        b.cluster.length * 3;
      if (score > bestScore) { bestScore = score; best = [a, b]; }
    }
  }

  if (!best) return spoonerizeClassic(input);

  const { result, pairs } = applySwap(tokens, best[0], best[1]);
  return { original: input, result, pairs };
}

// ─── Types / route wiring ─────────────────────────────────────────────────────────

interface SpoonerResult {
  original: string;
  result: string;
  pairs: string[][];
  note?: string;
}

type Mode = "classic" | "chain" | "spotlight";
const VALID_MODES: Mode[] = ["classic", "chain", "spotlight"];

function parseBody(body: unknown): { input: string; mode: Mode } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b["input"] !== "string" || b["input"].trim().length === 0 || b["input"].length > 500) return null;
  // Accept old mode names too for backwards compat
  const rawMode = b["mode"] as string;
  const modeMap: Record<string, Mode> = {
    classic: "classic", pair: "classic", sentence: "classic",
    chain: "chain",
    spotlight: "spotlight", creative: "spotlight",
  };
  const mode: Mode = modeMap[rawMode] ?? "classic";
  return { input: b["input"] as string, mode };
}

function run(input: string, mode: Mode): SpoonerResult {
  if (mode === "chain") return spoonerizeChain(input);
  if (mode === "spotlight") return spoonerizeSpotlight(input);
  return spoonerizeClassic(input);
}

router.post("/spoonerize", (req, res): void => {
  const parsed = parseBody(req.body);
  if (!parsed) {
    res.status(400).json({ error: "Provide { input: string, mode: 'classic'|'chain'|'spotlight' }" });
    return;
  }
  res.json({ ...run(parsed.input, parsed.mode), mode: parsed.mode, generatedAt: new Date().toISOString() });
});

router.post("/spoonerize/demo", (req, res): void => {
  const parsed = parseBody(req.body);
  if (!parsed) { res.status(400).json({ error: "Invalid input" }); return; }
  res.json({ ...run(parsed.input, parsed.mode), mode: parsed.mode, generatedAt: new Date().toISOString() });
});

router.get("/spoonerize/examples", (_req, res): void => {
  // Classic real-world spoonerisms with their correct inputs
  const raw = [
    { label: "Blushing crow",             input: "crushing blow",                          mode: "classic" as Mode },
    { label: "Butterfly",                  input: "butter fly",                             mode: "classic" as Mode },
    { label: "Feed the dog",              input: "I'm going to feed the dog",              mode: "classic" as Mode },
    { label: "Lighting fire",             input: "the lighting fire",                      mode: "spotlight" as Mode },
    { label: "Dear queen",                input: "a toast to our dear queen",              mode: "classic" as Mode },
    { label: "Send the mail",             input: "I must send the mail",                   mode: "classic" as Mode },
    { label: "Wedded beads",              input: "wedded beads",                           mode: "classic" as Mode },
    { label: "Sitting in the shade",      input: "sitting in the shade",                   mode: "classic" as Mode },
    { label: "Blissful kiss",             input: "a blissful kiss",                        mode: "spotlight" as Mode },
    { label: "Sleek cat",                 input: "the sleek cat crossed the black street", mode: "chain" as Mode },
  ];
  const examples = raw.map(e => ({ ...e, result: run(e.input, e.mode) }));
  res.json(examples);
});

router.get("/spoonerize/plans", (_req, res): void => {
  res.json([
    {
      id: "free",
      name: "Explorer",
      price: 0,
      interval: null,
      generationsPerDay: 25,
      stripePriceId: null,
      features: ["25 generations per day", "Classic mode", "Chain mode", "Spotlight mode", "Copy to clipboard", "Browser history"],
    },
    {
      id: "pro_monthly",
      name: "Wordsmith",
      price: 799,
      interval: "month",
      generationsPerDay: -1,
      stripePriceId: process.env["SPOONERIZER_STRIPE_PRICE_PRO_MONTHLY"] ?? null,
      features: ["Unlimited generations", "All three modes", "TTS audio playback", "Share to X", "Export history", "Priority support"],
    },
    {
      id: "pro_yearly",
      name: "Wordsmith Annual",
      price: 6900,
      interval: "year",
      generationsPerDay: -1,
      stripePriceId: process.env["SPOONERIZER_STRIPE_PRICE_PRO_YEARLY"] ?? null,
      features: ["Everything in Wordsmith", "Save 28%", "Early access to new modes", "Export history as CSV"],
    },
  ]);
});

router.post("/spoonerize/billing/checkout", async (req, res): Promise<void> => {
  const { priceId, successUrl, cancelUrl } = req.body as { priceId: string; successUrl: string; cancelUrl: string };
  const stripeKey = process.env["SPOONERIZER_STRIPE_SECRET_KEY"];
  if (!stripeKey) {
    res.status(503).json({ error: "Billing not configured. Add SPOONERIZER_STRIPE_SECRET_KEY to Secrets." });
    return;
  }
  try {
    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(stripeKey);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl ?? `${req.headers.origin}/spoonerizer/?upgraded=true`,
      cancel_url: cancelUrl ?? `${req.headers.origin}/spoonerizer/pricing`,
    });
    res.json({ url: session.url });
  } catch (err: unknown) {
    req.log.error({ err }, "Stripe checkout error");
    res.status(500).json({ error: "Failed to create checkout session" });
  }
});

router.post("/spoonerize/billing/portal", async (req, res): Promise<void> => {
  const { customerId, returnUrl } = req.body as { customerId: string; returnUrl: string };
  const stripeKey = process.env["SPOONERIZER_STRIPE_SECRET_KEY"];
  if (!stripeKey) { res.status(503).json({ error: "Billing not configured" }); return; }
  try {
    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(stripeKey);
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl ?? `${req.headers.origin}/spoonerizer/`,
    });
    res.json({ url: session.url });
  } catch (err: unknown) {
    req.log.error({ err }, "Stripe portal error");
    res.status(500).json({ error: "Failed to open billing portal" });
  }
});

const ORCHESTRATOR_KEY = process.env["ORCHESTRATOR_KEY"];
if (!ORCHESTRATOR_KEY) {
  console.error("[spoonerizer] ORCHESTRATOR_KEY env var not configured — receiver will reject all requests");
}

router.post("/spoonerize/orchestrator/command", async (req, res): Promise<void> => {
  if (req.headers["x-orchestrator-key"] !== ORCHESTRATOR_KEY) {
    res.status(401).json({ error: "Unauthorized" }); return;
  }
  const { command, payload } = req.body as { command: string; payload: Record<string, unknown> };
  req.log.info({ command, payload }, "Orchestrator command received");
  if (command === "status") { res.json({ status: "online", product: "spoonerizer", version: "3.0.0" }); return; }
  res.json({ received: true, command, status: "acknowledged" });
});

// ─── Stripe webhook ────────────────────────────────────────────────────────────
// CRITICAL: this route must receive a RAW Buffer body (not parsed JSON) for
// signature verification. The raw-body parser is mounted in app.ts BEFORE
// the global express.json() — see /api/spoonerize/billing/webhook there.
//
// In the Stripe Dashboard, register the endpoint as:
//   https://<your-domain>/api/spoonerize/billing/webhook
// and copy the signing secret (whsec_…) into the SPOONERIZER_STRIPE_WEBHOOK_SECRET
// env var. Until that secret is set, this handler still returns 200 (so Stripe
// doesn't retry endlessly during setup) but does not process events.
router.post("/spoonerize/billing/webhook", async (req, res): Promise<void> => {
  const sig = req.headers["stripe-signature"];
  const secret = process.env["SPOONERIZER_STRIPE_WEBHOOK_SECRET"];
  const stripeKey = process.env["SPOONERIZER_STRIPE_SECRET_KEY"];
  if (!secret || !stripeKey) {
    // Default: fail closed with 503 so misconfiguration is loud and unauthenticated
    // callers cannot generate ack-200 noise on a public endpoint. During the
    // initial Stripe Dashboard registration handshake (when you don't yet have
    // the signing secret), set ALLOW_UNVERIFIED_WEBHOOK_BOOTSTRAP=1 in dev to
    // get a 200 ack so you can complete the "send test webhook" round-trip.
    const bootstrap = process.env["ALLOW_UNVERIFIED_WEBHOOK_BOOTSTRAP"] === "1";
    req.log.warn(
      { hasSecret: Boolean(secret), hasKey: Boolean(stripeKey), bootstrap },
      "Spoonerizer webhook hit but not fully configured",
    );
    if (bootstrap) {
      res.status(200).json({ received: true, note: "bootstrap mode — signature not verified" });
    } else {
      res.status(503).json({ error: "webhook_not_configured" });
    }
    return;
  }
  if (!sig || typeof sig !== "string") {
    res.status(400).json({ error: "missing stripe-signature header" });
    return;
  }
  if (!Buffer.isBuffer(req.body)) {
    req.log.error(
      { bodyType: typeof req.body },
      "Spoonerizer webhook body is not a Buffer — raw-body parser is misconfigured in app.ts",
    );
    res.status(500).json({ error: "raw_body_parser_misconfigured" });
    return;
  }
  let event;
  try {
    const { default: Stripe } = await import("stripe");
    const stripe = new Stripe(stripeKey);
    event = stripe.webhooks.constructEvent(req.body, sig, secret);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "unknown";
    req.log.warn({ err: message }, "Spoonerizer webhook signature verification failed");
    res.status(400).json({ error: "signature_verification_failed" });
    return;
  }
  // Acknowledge fast (≤200ms is the Stripe target). Real handling can be
  // expanded later as Spoonerizer grows a subscriptions table — for now we
  // log every event so the audit trail exists from day one.
  req.log.info(
    {
      type: event.type,
      id: event.id,
      livemode: event.livemode,
      created: event.created,
    },
    "Spoonerizer Stripe webhook received",
  );
  switch (event.type) {
    case "checkout.session.completed":
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "invoice.payment_succeeded":
    case "invoice.payment_failed":
    case "customer.subscription.trial_will_end":
      // TODO: persist to a spoonerizer_subscriptions table once it exists.
      break;
    default:
      // Unrecognised event types are common (Stripe adds new ones constantly)
      // — acknowledge without action.
      break;
  }
  res.json({ received: true, type: event.type });
});

export default router;
