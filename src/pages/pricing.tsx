import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";

interface Plan {
  id: string;
  name: string;
  price: number;
  interval: string | null;
  generationsPerDay: number;
  stripePriceId: string | null;
  features: string[];
}

export default function Pricing() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingOut, setCheckingOut] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/spoonerize/plans")
      .then((r) => r.json())
      .then(setPlans)
      .catch(() => toast.error("Could not load plans"))
      .finally(() => setLoading(false));
  }, []);

  const checkout = async (plan: Plan) => {
    if (!plan.stripePriceId) {
      toast.info("Payments not yet configured — coming soon");
      return;
    }
    setCheckingOut(plan.id);
    try {
      const origin = window.location.origin + window.location.pathname.replace(/pricing.*/, "");
      const r = await fetch("/api/spoonerize/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priceId: plan.stripePriceId,
          successUrl: origin,
          cancelUrl: window.location.href,
        }),
      });
      if (!r.ok) throw new Error("Checkout failed");
      const { url } = await r.json();
      window.location.href = url;
    } catch {
      toast.error("Checkout unavailable — please try again later");
    } finally {
      setCheckingOut(null);
    }
  };

  const formatPrice = (price: number, interval: string | null) => {
    if (price === 0) return "Free";
    const dollars = (price / 100).toFixed(2).replace(/\.00$/, "");
    return `$${dollars}${interval ? `/${interval}` : ""}`;
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="font-display text-xl font-semibold tracking-tight text-foreground hover:text-primary transition-colors">
            Spoonerizer
          </Link>
          <nav className="flex items-center gap-6 text-sm">
            <Link href="/history" className="text-muted-foreground hover:text-foreground transition-colors">
              History
            </Link>
            <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors">
              Generator
            </Link>
          </nav>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-16">
        <div className="mb-12">
          <h1 className="font-display text-4xl sm:text-5xl font-medium text-foreground leading-tight mb-4">
            Simple, honest{" "}
            <span className="italic text-primary">pricing</span>
          </h1>
          <p className="text-lg text-muted-foreground leading-relaxed max-w-xl">
            Start free. Upgrade when the words start flowing faster than the limit allows.
          </p>
        </div>

        {loading ? (
          <div className="flex items-center gap-3 text-muted-foreground py-12">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">Loading plans...</span>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-6">
            {plans.map((plan) => {
              const isPro = plan.price > 0;
              return (
                <div
                  key={plan.id}
                  className={`relative rounded-xl border p-8 bg-card flex flex-col gap-6 ${
                    isPro ? "border-primary/50 shadow-lg" : "border-border"
                  }`}
                >
                  {isPro && (
                    <div className="absolute -top-3 left-6">
                      <span className="bg-primary text-primary-foreground text-xs font-semibold px-3 py-1 rounded-full">
                        Recommended
                      </span>
                    </div>
                  )}

                  <div className="space-y-2">
                    <h2 className="font-display text-2xl font-medium text-foreground">{plan.name}</h2>
                    <div className="flex items-baseline gap-1">
                      <span className="font-display text-4xl font-semibold text-foreground">
                        {formatPrice(plan.price, null)}
                      </span>
                      {plan.interval && (
                        <span className="text-muted-foreground text-sm">/{plan.interval}</span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {plan.generationsPerDay === -1
                        ? "Unlimited generations per day"
                        : `${plan.generationsPerDay} generations per day`}
                    </p>
                  </div>

                  <Separator />

                  <ul className="space-y-3 flex-1">
                    {plan.features.map((feature, i) => (
                      <li key={i} className="flex items-start gap-3 text-sm">
                        <Check className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                        <span className="text-foreground">{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    onClick={() => plan.price === 0 ? (window.location.href = "/") : checkout(plan)}
                    disabled={checkingOut === plan.id}
                    variant={isPro ? "default" : "outline"}
                    className="w-full font-medium"
                    size="lg"
                  >
                    {checkingOut === plan.id ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Processing...</>
                    ) : plan.price === 0 ? (
                      "Start for free"
                    ) : (
                      "Upgrade to Pro"
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        )}

        <p className="mt-8 text-sm text-muted-foreground text-center">
          All plans include access to Word Pair, Sentence, and Creative modes.
          <br />
          Pro subscriptions can be cancelled anytime.
        </p>
      </main>

      <footer className="border-t border-border mt-8">
        <div className="max-w-3xl mx-auto px-6 py-6 flex items-center justify-between text-sm text-muted-foreground">
          <span className="font-display italic">Spoonerizer</span>
          <div className="flex gap-4">
            <Link href="/" className="hover:text-foreground transition-colors">Generator</Link>
            <Link href="/history" className="hover:text-foreground transition-colors">History</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
