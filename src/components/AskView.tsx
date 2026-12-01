import {
  BarChart3,
  ChevronRight,
  Loader2,
  SendHorizontal,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Coupon } from "../lib/coupons";
import {
  answer,
  loadSales,
  SUGGESTED,
  weekLabel,
  type Answer,
  type Block,
  type Dataset,
} from "../lib/insights";

function Change({ c }: { c: number | null }) {
  if (c === null) return <span className="ask-new">new</span>;
  if (Math.round(c * 100) === 0) return <span className="ask-flat">flat</span>;
  return (
    <span
      className={c >= 0 ? "ask-up" : "ask-down"}
    >{`${c >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(c * 100))}%`}</span>
  );
}

/** The offer for a product, if there is one (matched on its name or the offer's match names). */
function offerFor(product: string, offers: Coupon[]) {
  const key = (s: string) =>
    s
      .toLowerCase()
      .replace(/&|\band\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const p = key(product);
  return offers.find((o) =>
    [o.product, ...(o.match ?? [])].some((m) => key(m) === p),
  );
}

function BlockView({
  b,
  offers,
  onOffer,
}: {
  b: Block;
  offers: Coupon[];
  onOffer: (c: Coupon) => void;
}) {
  if (b.type === "text") return <p className="ask-text">{b.text}</p>;
  if (b.type === "note") return <p className="ask-note">{b.text}</p>;
  if (b.type === "bars") {
    const max = Math.max(1, ...b.items.map((i) => i.value));
    return (
      <div>
        <h4 className="ask-title">{b.title}</h4>
        {b.items.map((i) => {
          const offer = offerFor(i.label, offers);
          return (
            <div
              key={i.label}
              className={`ask-bar ${offer ? "has-offer" : ""}`}
              {...(offer && {
                role: "button",
                tabIndex: 0,
                onClick: () => onOffer(offer),
                title: `${offer.offer}: open offer`,
              })}
            >
              <span className="ask-bar-label">
                <span className="ask-bar-name">{i.label}</span>
                {offer && <span className="ask-tag offer">{offer.offer}</span>}
              </span>
              <span className="ask-bar-track">
                <i style={{ width: `${(i.value / max) * 100}%` }} />
              </span>
              <span className="ask-bar-val">
                <b>{i.value.toLocaleString()}</b>
                <Change c={i.change} />
              </span>
            </div>
          );
        })}
      </div>
    );
  }
  if (b.type === "table")
    return (
      <div>
        <h4 className="ask-title">{b.title}</h4>
        <table className="ask-table">
          <thead>
            <tr>
              {b.columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r, i) => (
              <tr key={i}>
                {r.map((cell, j) => (
                  <td key={j}>
                    {typeof cell === "string" ? (
                      cell
                    ) : (
                      <Change c={cell.change} />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <div>
      <h4 className="ask-title">{b.title}</h4>
      {b.items.map((s) => {
        const offer = offerFor(s.product, offers);
        return (
          <div
            key={s.product}
            className={`ask-product ${offer ? "has-offer" : ""}`}
            {...(offer && {
              role: "button",
              tabIndex: 0,
              onClick: () => onOffer(offer),
              title: `${offer.offer}: open offer`,
            })}
          >
            <span className="ask-img">
              {s.imageUrl ? (
                <img src={s.imageUrl} alt="" loading="lazy" />
              ) : (
                <BarChart3 size={22} />
              )}
            </span>
            <span className="ask-product-text">
              <b>{s.product}</b>
              <span className="ask-tags">
                {s.npdWeek !== undefined && (
                  <span className="ask-tag">NPD · wk {s.npdWeek}</span>
                )}
                {offer && <span className="ask-tag offer">{offer.offer}</span>}
              </span>
            </span>
            <span className="ask-bar-val">
              <b>{s.units.toLocaleString()}</b>
              <Change c={s.change} />
            </span>
            {offer && <ChevronRight size={16} className="ask-go" />}
          </div>
        );
      })}
    </div>
  );
}

interface Turn {
  q: string;
  a: Answer;
}

/** Admin only (preview): ask questions about the weekly sales extract. Sample data; AI not connected yet. */
export function AskView({
  libraryBase,
  offers,
  onOpenOffer,
}: {
  libraryBase: string;
  offers: Coupon[];
  onOpenOffer: (id: string) => void;
}) {
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadSales(libraryBase)
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, [libraryBase]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, thinking]);

  const ask = (q: string) => {
    const question = q.trim();
    if (!question || !data) return;
    setText("");
    setThinking(true);
    // A short pause so it reads like the real (AI) version will.
    setTimeout(() => {
      setTurns((t) => [...t, { q: question, a: answer(question, data) }]);
      setThinking(false);
    }, 450);
  };

  const products = data ? new Set(data.rows.map((r) => r.product)).size : 0;
  const cats = data ? new Set(data.rows.map((r) => r.category)).size : 0;
  const latest = data?.weeks[data.weeks.length - 1];

  return (
    <div className="view ask-view">
      <header className="page-head">
        <h1>Ask ShelfScan</h1>
        <p>
          Questions about the weekly sales extract. Admin preview with sample
          data.
        </p>
      </header>

      <div className="ask-data">
        <BarChart3 size={20} />
        <span>
          <b>{latest ? `Sales data: ${weekLabel(latest)}` : "Sales data"}</b>
          <small>
            {data
              ? `${products} products · ${cats} categories · ${data.weeks.length} weeks · sample data`
              : (error ?? "Loading…")}
          </small>
        </span>
      </div>

      {!turns.length && (
        <>
          <h2 className="ask-hero">Ask about this week’s sales</h2>
          <p className="muted small" style={{ margin: "-4px 2px 4px" }}>
            Answers come only from your sales extract.
          </p>
        </>
      )}

      <div className="ask-thread">
        {turns.map((t, i) => (
          <div key={i} className="ask-turn">
            <div className="ask-q">{t.q}</div>
            <div className="ask-a">
              {t.a.blocks.map((b, j) => (
                <BlockView
                  key={j}
                  b={b}
                  offers={offers}
                  onOffer={(c) => onOpenOffer(c.id)}
                />
              ))}
              <div className="ask-src">{t.a.source}</div>
            </div>
            {i === turns.length - 1 && (
              <div className="ask-chips">
                {t.a.followUps.map((f) => (
                  <button
                    key={f}
                    className="chip"
                    onClick={() => ask(f)}
                    disabled={thinking}
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {thinking && (
          <div className="ask-a ask-thinking">
            <Loader2 size={16} className="spin" /> Working it out…
          </div>
        )}
        <div ref={endRef} />
      </div>

      {!turns.length && (
        <div className="ask-suggest">
          {SUGGESTED.map((s) => (
            <button key={s} onClick={() => ask(s)} disabled={!data}>
              <Sparkles size={15} /> {s}
            </button>
          ))}
        </div>
      )}

      <form
        className="ask-input"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={turns.length ? "Ask a follow-up…" : "Ask a question…"}
          disabled={!data}
        />
        <button aria-label="Ask" disabled={!text.trim() || !data || thinking}>
          <SendHorizontal size={18} />
        </button>
      </form>
      <p className="muted small ask-demo">
        Demo mode: questions are matched to sample reports. The AI isn’t
        connected yet.
      </p>
    </div>
  );
}
