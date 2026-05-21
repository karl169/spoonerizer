import { useState, useCallback } from "react";
import { Link } from "wouter";
import { Trash2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";

const HISTORY_KEY = "spoonerizer-history";

interface HistoryEntry {
  original: string;
  result: string;
  mode: string;
  generatedAt: string;
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function modeLabel(mode: string) {
  if (mode === "pair") return "Word Pair";
  if (mode === "sentence") return "Sentence";
  if (mode === "creative") return "Creative";
  return mode;
}

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function History() {
  const [entries, setEntries] = useState<HistoryEntry[]>(() => loadHistory());

  const clearAll = useCallback(() => {
    localStorage.removeItem(HISTORY_KEY);
    setEntries([]);
    toast.success("History cleared");
  }, []);

  const removeEntry = useCallback((index: number) => {
    const next = [...entries];
    next.splice(index, 1);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    setEntries(next);
  }, [entries]);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="font-display text-xl font-semibold tracking-tight text-foreground hover:text-primary transition-colors">
            Spoonerizer
          </Link>
          <nav className="flex items-center gap-6 text-sm">
            <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors">
              Generator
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
        <div className="flex items-start justify-between gap-4 mb-10">
          <div>
            <h1 className="font-display text-4xl font-medium text-foreground mb-2">
              Your <span className="italic text-primary">History</span>
            </h1>
            <p className="text-muted-foreground">
              {entries.length > 0
                ? `${entries.length} transposition${entries.length !== 1 ? "s" : ""} on this device`
                : "No transpositions yet"}
            </p>
          </div>
          {entries.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearAll}
              className="text-muted-foreground hover:text-destructive shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" />
              Clear all
            </Button>
          )}
        </div>

        {entries.length === 0 ? (
          <div className="py-20 text-center space-y-4">
            <div className="font-display text-6xl text-muted-foreground/20 italic select-none">
              flutter by
            </div>
            <p className="text-muted-foreground text-sm max-w-xs mx-auto">
              Your transpositions will appear here. History is stored in your browser and never leaves your device.
            </p>
            <Link href="/">
              <Button variant="outline" size="sm" className="mt-2">
                Try the generator
              </Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-0">
            {entries.map((entry, i) => (
              <div key={i}>
                {i > 0 && <Separator />}
                <div className="group py-5 flex items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="text-xs">
                        {modeLabel(entry.mode)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">{formatDate(entry.generatedAt)}</span>
                    </div>
                    <div className="flex items-baseline gap-3 flex-wrap">
                      <span className="text-muted-foreground font-display italic text-sm">{entry.original}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-primary/60 shrink-0" />
                      <span className="font-display italic text-lg font-medium text-foreground">{entry.result}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => removeEntry(i)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive p-1 shrink-0"
                    aria-label="Remove"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-border mt-8">
        <div className="max-w-3xl mx-auto px-6 py-6 flex items-center justify-between text-sm text-muted-foreground">
          <span className="font-display italic">Spoonerizer</span>
          <div className="flex gap-4">
            <Link href="/" className="hover:text-foreground transition-colors">Generator</Link>
            <Link href="/pricing" className="hover:text-foreground transition-colors">Pricing</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
