import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { t, useLang } from "../lib/i18n";
import { useCart } from "../lib/CartContext";
import { useSessionProfile } from "../lib/useSessionProfile";
import LanguageSwitcher from "../components/LanguageSwitcher";
import StaffMenu from "../components/StaffMenu";
import TelegramIcon from "../components/TelegramIcon";
import { telegramUrl } from "../lib/telegram";
import DigitSearch from "../components/DigitSearch";
import DrawBanner from "../components/DrawBanner";
import TicketResults from "../components/TicketResults";
import CartDrawer from "../components/CartDrawer";
import WinnerChecker from "../components/WinnerChecker";
import BrandBadge from "../components/BrandBadge";
import { matchesDigits } from "../lib/ticketMatch";
import { useLiveTickets } from "../lib/useLiveTickets";
import { useCartGuard } from "../lib/useCartGuard";
import { visibleOnly } from "../lib/ticketVisibility";
import { isSalesClosed, useSalesClosedThrough } from "../lib/salesCutoff";
import CartSoldNotice from "../components/CartSoldNotice";

export default function AgentShop() {
  const { slug } = useParams();
  const [lang, setLang] = useLang();
  const { profile: staffProfile } = useSessionProfile();
  const [agent, setAgent] = useState(null);
  const [allTickets, setAllTickets] = useState([]); // every ticket in this shop, incl. past draws
  const [draws, setDraws] = useState([]);
  const [groups, setGroups] = useState([]);
  const [resultsDraw, setResultsDraw] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [digits, setDigits] = useState([]);
  const [anywhere, setAnywhere] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const { cart } = useCart();
  const cartGuard = useCartGuard();
  const closedThrough = useSalesClosedThrough();
  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);

  // Loads the agent and everything their shop shows. quiet = a background
  // resync: no loading screen, and on failure keep showing what we have.
  const loadData = useCallback(
    async ({ quiet = false } = {}) => {
      const seq = ++loadSeqRef.current;
      const isCurrent = () => mountedRef.current && seq === loadSeqRef.current;
      if (!quiet) {
        setLoading(true);
        setNotFound(false);
      }
      const agentRes = await supabase
        .from("agents")
        .select("*")
        .eq("slug", slug)
        .eq("active", true)
        .maybeSingle();
      if (!isCurrent()) return;
      if (agentRes.error) {
        if (quiet) throw agentRes.error;
        setNotFound(true);
        setLoading(false);
        return;
      }
      if (!agentRes.data) {
        // Shop was deactivated (or never existed) — show that, even mid-visit.
        setNotFound(true);
        setLoading(false);
        return;
      }
      setAgent(agentRes.data);

      const [ticketsRes, groupsRes, resultsDrawRes, allDrawsRes] = await Promise.all([
        supabase.from("tickets").select("*").eq("agent_id", agentRes.data.id).order("number"),
        supabase.from("groups").select("*").order("sort_order"),
        supabase
          .from("draws")
          .select("*")
          .eq("published", true)
          .order("draw_date", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from("draws").select("*"),
      ]);
      if (!isCurrent()) return;
      if (quiet && ticketsRes.error) throw ticketsRes.error;
      const ticketsData = ticketsRes.data || [];
      setAllTickets(ticketsData);
      setDraws(allDrawsRes.data || []);
      setGroups(groupsRes.data || []);
      setResultsDraw(resultsDrawRes.data || null);
      const maxLen = Math.max(6, ...visibleOnly(ticketsData, allDrawsRes.data || []).map((tk) => tk.number.length));
      // Keep whatever the customer has typed unless the number length changed.
      setDigits((prev) => (prev.length === maxLen ? prev : Array(maxLen).fill("")));
      setLoading(false);
    },
    [slug]
  );

  useEffect(() => {
    mountedRef.current = true;
    loadData();
    return () => {
      mountedRef.current = false;
    };
  }, [loadData]);

  // Next draw + expired-draw hiding, worked out from the loaded data so live
  // updates keep them correct too (same rules as the main storefront).
  const { tickets, nextDraw } = useMemo(() => {
    const referencedDrawIds = new Set(
      allTickets.filter((tk) => tk.status === "available" && tk.draw_id).map((tk) => tk.draw_id)
    );
    const upcoming = draws
      .filter((d) => referencedDrawIds.has(d.id) && !isSalesClosed(d.draw_date, closedThrough))
      .sort((a, b) => (a.draw_date < b.draw_date ? -1 : 1));
    return { tickets: visibleOnly(allTickets, draws, closedThrough), nextDraw: upcoming[0] || null };
  }, [allTickets, draws, closedThrough]);

  useLiveTickets({
    channelName: `agent-shop-tickets-${slug}`,
    enabled: !!agent && !loading && !notFound,
    belongsHere: (row) => !!agent && row.agent_id === agent.id,
    setTickets: setAllTickets,
    resync: async () => {
      await loadData({ quiet: true });
      await cartGuard.recheck();
    },
    onGone: cartGuard.dropIds,
    shouldResync: (row) => row.draw_id && !draws.some((d) => d.id === row.draw_id),
  });

  const digitLength = digits.length || 6;
  const availableCount = useMemo(() => tickets.filter((tk) => tk.status === "available").length, [tickets]);
  const matchCount = useMemo(() => {
    const filled = digits.filter(Boolean).length;
    if (!filled) return null;
    return tickets.filter((tk) => tk.status === "available" && matchesDigits(tk.number, digits, anywhere)).length;
  }, [tickets, digits, anywhere]);

  // Called by the cart after staff complete a Sell: mark those tickets sold
  // in this page's own copy of the list so they disappear immediately.
  function markSoldLocally(ids) {
    const sold = new Set(ids);
    setAllTickets((prev) => prev.map((tk) => (sold.has(tk.id) ? { ...tk, status: "sold" } : tk)));
  }

  function clearSearch() {
    setDigits(Array(digitLength).fill(""));
  }

  if (loading) {
    return (
      <div className="ov-page" style={{ padding: 60, textAlign: "center", color: "#5A6560" }}>
        {t(lang, "loadingTickets")}
      </div>
    );
  }
  if (notFound) {
    return (
      <div className="ov-page" style={{ padding: 60, textAlign: "center", color: "#5A6560" }}>
        <div style={{ fontWeight: 700, color: "#0E1512", marginBottom: 6 }}>{t(lang, "couldntLoadShop")}</div>
        <div>{t(lang, "shopInactive")}</div>
        <Link to="/" className="ov-nav-link" style={{ marginTop: 16, display: "inline-flex" }}>
          {t(lang, "goToMainStorefront")}
        </Link>
      </div>
    );
  }

  return (
    <div className="ov-page">
      <header className="ov-header">
        <div className="ov-brand">
          <BrandBadge />
          <div>
            <div className="ov-brand-name">{t(lang, "shopPossessive", { name: agent.name })}</div>
            <div style={{ fontSize: 11, color: "#5A6560" }}>{t(lang, "viaOracleVault")}</div>
          </div>
        </div>
        {staffProfile?.role === "admin" && <StaffMenu label="Admin setting" settingsTo="/admin" />}
        {staffProfile?.role === "agent" && (
          <StaffMenu
            label={staffProfile.display_name ? `${staffProfile.display_name}'s Setting` : "My Setting"}
            settingsTo="/agent"
          />
        )}
        <LanguageSwitcher lang={lang} onChange={setLang} />
        <Link to="/" className="ov-nav-link">
          {t(lang, "mainStorefront")}
        </Link>
        <Link to="/my-tickets" className="ov-nav-link">
          {t(lang, "myTickets")}
        </Link>
      </header>

      <section className="ov-hero-section" id="top">
        <div className="ov-hero-inner">
          <div className="ov-hero-grid">
            <div className="ov-hero" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {nextDraw && <div className="ov-next-draw-pill">{t(lang, "nextDraw", { date: nextDraw.label })}</div>}
              {agent.hero_image_url && (
                <img
                  src={agent.hero_image_url}
                  alt={agent.name}
                  style={{ width: "100%", maxHeight: 180, objectFit: "cover", borderRadius: 16 }}
                  onError={(e) => (e.target.style.display = "none")}
                />
              )}
              <h1>{t(lang, "searchTicketsHeading", { n: availableCount })}</h1>
              <p>{t(lang, "searchTicketsSub")}</p>
            </div>
            <DigitSearch
              lang={lang}
              length={digitLength}
              digits={digits}
              setDigits={setDigits}
              anywhere={anywhere}
              setAnywhere={setAnywhere}
              resultSummary={
                digits.filter(Boolean).length
                  ? `${matchCount} match${matchCount === 1 ? "" : "es"}`
                  : "All tickets shown"
              }
            />
          </div>
          <DrawBanner lang={lang} draw={resultsDraw} />
        </div>
      </section>

      <TicketResults
        lang={lang}
        tickets={tickets}
        groups={groups}
        digits={digits}
        anywhere={anywhere}
        onClearSearch={clearSearch}
      />

      <footer className="ov-footer">
        <div className="ov-footer-inner">
          <span>{t(lang, "footerNotice")}</span>
        </div>
      </footer>

      {(agent.telegram || (cart.length > 0 && !cartOpen)) && (
        <div className="ov-fab-group">
          {/* The agent's OWN Telegram only; with none set there is no Telegram button at all. */}
          {agent.telegram && (
            <a
              href={telegramUrl(agent.telegram)}
              target="_blank"
              rel="noopener noreferrer"
              className="ov-cart-fab ov-telegram-fab"
              aria-label={t(lang, "telegram")}
            >
              <TelegramIcon />
              <span className="ov-telegram-fab-label">{t(lang, "telegram")}</span>
            </a>
          )}
          {cart.length > 0 && !cartOpen && (
            <button className="ov-cart-fab" onClick={() => setCartOpen(true)}>
              {t(lang, "cartCount", { n: cart.length })}
            </button>
          )}
        </div>
      )}

      <CartDrawer
        lang={lang}
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        agentId={agent.id}
        currencyOverride={agent.currency_symbol}
        shopName={agent.name}
        onSold={markSoldLocally}
      />
      <CartSoldNotice lang={lang} numbers={cartGuard.removedNumbers} onDismiss={cartGuard.dismiss} />
      <WinnerChecker />
    </div>
  );
}
