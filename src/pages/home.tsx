import { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { Volume2, VolumeX, Copy, Share2, ArrowRight, ArrowDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

type Mode = "classic" | "chain" | "spotlight";

interface SpoonerismResult {
  original: string;
  result: string;
  pairs: string[][];
  mode: Mode;
  generatedAt: string;
  note?: string;
}

interface Example {
  label: string;
  input: string;
  mode: string;
  result: SpoonerismResult;
}

interface HistoryEntry {
  original: string;
  result: string;
  mode: string;
  generatedAt: string;
}

const USAGE_KEY = "spoonerizer-usage";
const HISTORY_KEY = "spoonerizer-history";
const FREE_LIMIT = 25;

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function getUsage(): { count: number; date: string } {
  try {
    const raw = localStorage.getItem(USAGE_KEY);
    if (!raw) return { count: 0, date: getTodayStr() };
    const parsed = JSON.parse(raw);
    if (parsed.date !== getTodayStr()) return { count: 0, date: getTodayStr() };
    return parsed;
  } catch {
    return { count: 0, date: getTodayStr() };
  }
}

function incrementUsage() {
  const usage = getUsage();
  const next = { count: usage.count + 1, date: getTodayStr() };
  localStorage.setItem(USAGE_KEY, JSON.stringify(next));
}

function readHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveToHistory(entry: HistoryEntry) {
  try {
    const arr = readHistory();
    // Don't duplicate the exact same result at the top
    if (arr.length > 0 && arr[0].original === entry.original && arr[0].result === entry.result) return;
    arr.unshift(entry);
    if (arr.length > 50) arr.splice(50);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(arr));
  } catch {}
}

function modeLabel(mode: string) {
  if (mode === "classic") return "Classic";
  if (mode === "chain") return "Chain";
  if (mode === "spotlight") return "Spotlight";
  return mode;
}

const MODES: { value: Mode; label: string; placeholder: string; description: string }[] = [
  {
    value: "classic",
    label: "Classic",
    placeholder: "e.g. crushing blow",
    description: "Finds the best content-word pair to swap — works for short phrases and full sentences",
  },
  {
    value: "chain",
    label: "Chain",
    placeholder: "e.g. the black cat sat on the brown mat",
    description: "Swaps multiple pairs in sequence — best for longer sentences",
  },
  {
    value: "spotlight",
    label: "Spotlight",
    placeholder: "e.g. a toast to our dear queen",
    description: "Finds the single most dramatic transposition — prioritises meaty consonant clusters",
  },
];

export default function Home() {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<Mode>("classic");
  const [result, setResult] = useState<SpoonerismResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [examples, setExamples] = useState<Example[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>(() => readHistory());
  const [usage, setUsage] = useState(() => getUsage());
  const [speaking, setSpeaking] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch("/api/spoonerize/examples")
      .then((r) => r.json())
      .then(setExamples)
      .catch(() => {});
  }, []);

  const remaining = Math.max(0, FREE_LIMIT - usage.count);
  const atLimit = remaining === 0;

  // When user clicks the input field — clear everything and save current result to history
  const handleInputFocus = useCallback(() => {
    if (result) {
      saveToHistory({ original: result.original, result: result.result, mode: result.mode, generatedAt: result.generatedAt });
      setHistory(readHistory());
      setResult(null);
      setInput("");
      if (speaking) {
        window.speechSynthesis.cancel();
        setSpeaking(false);
      }
    }
  }, [result, speaking]);

  const generate = useCallback(async () => {
    if (!input.trim()) {
      toast.error("Enter some text to spoonerize");
      return;
    }
    if (atLimit) {
      toast.error("Daily limit reached — upgrade to Pro for unlimited generations");
      return;
    }
    setLoading(true);
    setRevealed(false);
    try {
      const r = await fetch("/api/spoonerize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: input.trim(), mode }),
      });
      if (!r.ok) throw new Error("Request failed");
      const data: SpoonerismResult = await r.json();
      setResult(data);
      incrementUsage();
      setUsage(getUsage());
      setTimeout(() => setRevealed(true), 50);
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 100);
    } catch {
      toast.error("Something went wrong — please try again");
    } finally {
      setLoading(false);
    }
  }, [input, mode, atLimit]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) generate();
  };

  const copyResult = () => {
    if (!result) return;
    navigator.clipboard.writeText(result.result).then(() => toast.success("Copied to clipboard"));
  };

  const shareOnX = () => {
    if (!result) return;
    const text = `"${result.result}" — via Spoonerizer`;
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, "_blank");
  };

  const speakResult = () => {
    if (!result) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(result.result);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
    setSpeaking(true);
  };

  const loadExample = (ex: Example) => {
    if (result) {
      saveToHistory({ original: result.original, result: result.result, mode: result.mode, generatedAt: result.generatedAt });
    }
    setResult(null);
    setInput(ex.input);
    setMode(ex.result.mode as Mode);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const loadHistoryEntry = (entry: HistoryEntry) => {
    if (result) {
      saveToHistory({ original: result.original, result: result.result, mode: result.mode, generatedAt: result.generatedAt });
    }
    setResult(null);
    setInput(entry.original);
    setMode(entry.mode as Mode);
    setHistory(readHistory());
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const currentMode = MODES.find((m) => m.value === mode)!;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="font-display text-xl font-semibold tracking-tight text-foreground">Spoonerizer</span>
            <span className="hidden sm:inline text-xs text-muted-foreground border border-border rounded px-2 py-0.5 font-mono">
              Beta
            </span>
          </div>
          <nav className="flex items-center gap-6 text-sm">
            <Link href="/history" className="text-muted-foreground hover:text-foreground transition-colors">
              History
            </Link>
            <Link href="/pricing">
              <Button size="sm" variant="outline" className="font-medium">
                Upgrade
              </Button>
            </Link>
          </nav>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12">
        {/* Hero */}
        <div className="mb-10">
          <h1 className="font-display text-4xl sm:text-5xl font-medium text-foreground leading-tight mb-4">
            The Art of the{" "}
            <span className="italic text-primary">Spoonerism</span>
          </h1>
          <p className="text-base text-muted-foreground leading-relaxed max-w-xl">
            Transpose the leading consonant clusters of words to produce new, often absurd phrases.
            Named for the Reverend William Archibald Spooner, who did it accidentally with great regularity.
          </p>
        </div>

        {/* Generator */}
        <div className="space-y-4">
          {/* Mode tabs */}
          <div className="flex gap-2 flex-wrap">
            {MODES.map((m) => (
              <button
                key={m.value}
                onClick={() => setMode(m.value)}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-all duration-150 border ${
                  mode === m.value
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-foreground border-border hover:border-primary/40"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{currentMode.description}</p>

          {/* Input — clicking it clears everything and saves current result to history */}
          <div className="space-y-2">
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onFocus={handleInputFocus}
              onKeyDown={handleKeyDown}
              placeholder={result ? "Click here to start a new entry..." : currentMode.placeholder}
              className="resize-none text-base min-h-[96px] bg-card border-border focus:border-primary/60 transition-colors"
              maxLength={500}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
            />
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                {input.length}/500{input.length === 0 ? " — Cmd+Enter to generate" : ""}
              </span>
              {atLimit ? (
                <Link href="/pricing" className="text-xs text-primary underline underline-offset-2">
                  Limit reached — upgrade
                </Link>
              ) : (
                <span className="text-xs text-muted-foreground">{remaining} of {FREE_LIMIT} free today</span>
              )}
            </div>
          </div>

          <Button
            onClick={generate}
            disabled={loading || atLimit || !input.trim()}
            className="w-full sm:w-auto min-w-[160px] font-medium"
            size="lg"
          >
            {loading ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Transposing...</>
            ) : (
              <>Spoonerize <ArrowRight className="w-4 h-4 ml-2" /></>
            )}
          </Button>
        </div>

        {/* Result — two separate comparison fields */}
        {result && (
          <div
            ref={resultRef}
            className={`mt-8 transition-all duration-500 ${revealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"}`}
          >
            <Separator className="mb-7" />

            <div className="space-y-3">
              {/* Original field */}
              <div>
                <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2 block">
                  Original
                </span>
                <div
                  className="rounded-lg border border-border bg-muted/40 px-4 py-3 font-display text-lg italic text-muted-foreground select-text"
                  aria-label="Original text"
                  style={{ userSelect: "text" }}
                >
                  {result.original}
                </div>
              </div>

              {/* Arrow */}
              <div className="flex items-center justify-center py-1">
                <div className="flex items-center gap-2 text-primary/50">
                  <ArrowDown className="w-4 h-4" />
                  <span className="text-xs font-medium uppercase tracking-widest">transposed</span>
                  <ArrowDown className="w-4 h-4" />
                </div>
              </div>

              {/* Spoonerism field — prominent, no autocorrect */}
              <div>
                <span className="text-xs font-semibold uppercase tracking-widest text-primary/70 mb-2 block">
                  Spoonerism
                </span>
                <div
                  className="rounded-lg border-2 border-primary/30 bg-primary/5 px-5 py-4 font-display text-3xl sm:text-4xl font-medium italic text-foreground leading-tight select-text"
                  aria-label="Spoonerism result"
                  style={{ userSelect: "text" }}
                  translate="no"
                  lang="x-spoonerism"
                >
                  {result.result}
                </div>
              </div>

              {/* Note */}
              {result.note && (
                <p className="text-sm text-muted-foreground italic border border-border rounded-md px-4 py-3 bg-muted/40">
                  {result.note}
                </p>
              )}

              {/* Pair breakdown */}
              {result.pairs.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {result.pairs.slice(0, 4).map((pair, i) => (
                    <div key={i} className="flex items-center gap-1.5 text-sm bg-card border border-border rounded px-3 py-1">
                      <span className="text-muted-foreground">{pair[0]}</span>
                      <ArrowRight className="w-3 h-3 text-primary/50" />
                      <span className="font-medium text-primary">{pair[1]}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={speakResult}>
                  {speaking
                    ? <><VolumeX className="w-3.5 h-3.5 mr-1.5" />Stop</>
                    : <><Volume2 className="w-3.5 h-3.5 mr-1.5" />Listen</>}
                </Button>
                <Button variant="outline" size="sm" onClick={copyResult}>
                  <Copy className="w-3.5 h-3.5 mr-1.5" />Copy
                </Button>
                <Button variant="outline" size="sm" onClick={shareOnX}>
                  <Share2 className="w-3.5 h-3.5 mr-1.5" />Share on X
                </Button>
              </div>

              <p className="text-xs text-muted-foreground pt-1">
                Click the text field above to start a new entry — this result will be saved automatically.
              </p>
            </div>
          </div>
        )}

        {/* Spoonerism list — recent history, always visible after first use */}
        {history.length > 0 && (
          <div className="mt-12">
            <Separator className="mb-7" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-medium text-foreground">Recent Spoonerisms</h2>
              <Link href="/history" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
                See all
              </Link>
            </div>
            <div className="space-y-0">
              {history.slice(0, 6).map((entry, i) => (
                <div key={i}>
                  {i > 0 && <Separator />}
                  <button
                    onClick={() => loadHistoryEntry(entry)}
                    className="w-full group py-3.5 flex items-center gap-4 text-left hover:bg-muted/30 rounded-md px-2 -mx-2 transition-colors"
                  >
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <p className="text-sm text-muted-foreground truncate font-display italic">{entry.original}</p>
                      <p className="text-base font-display italic font-medium text-foreground truncate">{entry.result}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className="text-xs hidden sm:inline-flex">
                        {modeLabel(entry.mode)}
                      </Badge>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Examples — shown only when no history and no result */}
        {history.length === 0 && !result && examples.length > 0 && (
          <div className="mt-12">
            <Separator className="mb-7" />
            <div className="mb-5">
              <h2 className="font-display text-lg font-medium text-foreground mb-1">Classic Spoonerisms</h2>
              <p className="text-sm text-muted-foreground">Select any to try it yourself</p>
            </div>
            <div className="grid gap-2">
              {examples.map((ex, i) => (
                <button
                  key={i}
                  onClick={() => loadExample(ex)}
                  className="group text-left border border-border rounded-lg p-4 bg-card hover:border-primary/40 transition-all duration-150"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-foreground text-sm">{ex.label}</span>
                        <Badge variant="outline" className="text-xs capitalize">{modeLabel(ex.mode)}</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        <span className="font-display italic">{ex.input}</span>
                        <span className="text-primary mx-2">→</span>
                        <span className="font-display italic font-medium text-foreground">{ex.result.result}</span>
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-border mt-16">
        <div className="max-w-3xl mx-auto px-6 py-6 flex items-center justify-between text-sm text-muted-foreground">
          <span className="font-display italic">Spoonerizer</span>
          <div className="flex gap-4">
            <Link href="/pricing" className="hover:text-foreground transition-colors">Pricing</Link>
            <Link href="/history" className="hover:text-foreground transition-colors">History</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
