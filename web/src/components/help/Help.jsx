import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authClient } from "../../lib/auth-client.js";
import { useModules } from "../../lib/modules.js";

// V0.6.12 — in-app help. Topics are the Markdown files of docs/help/<lang>/ (bundled at build time, updated with
// every release). The « ? » button (or the « ? » key) opens a panel: ask a question in your own words, the search
// (no AI: normalised words, stems, synonyms, typo tolerance, page and role) points to the right section.
// Contextual « ? » links (HelpLink) open a given topic at a given section (index, the same in every language).

const HelpCtx = createContext({ open: () => {} });
export const useHelp = () => useContext(HelpCtx);

/** Small « ? » beside a block: opens the help at the explanation of that block */
export function HelpLink({ topic, section = 0, label }) {
  const { t } = useTranslation();
  const { open } = useHelp();
  return (
    <button type="button" className="help-link" title={label || t("Aide sur ce bloc")} aria-label={label || t("Aide sur ce bloc")}
            onClick={e => { e.preventDefault(); e.stopPropagation(); open(topic, section); }}>?</button>
  );
}

const pageOf = path => (path.startsWith("/tree") || path.startsWith("/persons") ? "tree" : path.startsWith("/ysnp") ? "ysnp"
  : path.startsWith("/admin") || path.startsWith("/dashboard") ? "admin" : "account");

export function HelpProvider({ children }) {
  const [state, setState] = useState({ open: false, topic: null, section: 0, n: 0 });
  const open = useCallback((topic = null, section = 0) => setState(s => ({ open: true, topic, section, n: s.n + 1 })), []);
  const close = useCallback(() => setState(s => ({ ...s, open: false })), []);
  const ctx = useMemo(() => ({ open }), [open]);

  // « ? » key anywhere, except while typing
  useEffect(() => {
    const onKey = e => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target;
      if (el?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return;
      e.preventDefault();
      setState(s => (s.open ? { ...s, open: false } : { open: true, topic: null, section: 0, n: s.n + 1 }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <HelpCtx.Provider value={ctx}>
      {children}
      <HelpFab open={state.open} onClick={() => (state.open ? close() : open())} />
      {state.open && <HelpPanel key={state.n} topicId={state.topic} sectionIndex={state.section} onClose={close} />}
    </HelpCtx.Provider>
  );
}

function HelpFab({ open, onClick }) {
  const { t } = useTranslation();
  const loc = useLocation();
  if (/^\/(tree|ysnp)\/s\//.test(loc.pathname)) return null;     // V0.6.14: a shared page shows only the tree
  return (
    <button type="button" className={open ? "help-fab on" : "help-fab"} onClick={onClick} aria-expanded={open}
            title={`${t("Aide")} (?)`} aria-label={t("Ouvrir l’aide")}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {open ? <path d="M6 6l12 12M18 6L6 18" />
              : <><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4.4" /><circle cx="12" cy="18" r=".6" fill="currentColor" /></>}
      </svg>
    </button>
  );
}

function HelpPanel({ topicId, sectionIndex, onClose }) {
  const { t, i18n } = useTranslation();
  const lang = ["fr", "en", "ar"].includes(i18n.language) ? i18n.language : i18n.language === "zh" ? "en" : "fr";   // V0.8.27: no Chinese help, English
  const { data: session } = authClient.useSession();
  const user = session?.user;
  const mods = useModules();
  const page = pageOf(useLocation().pathname);
  const level = !user ? 0 : user.role === "admin" ? 3 : (mods?.phylo || []).some(x => x.role === "contributor") ? 2 : 1;

  const [lib, setLib] = useState(null);          // { help module, topics, index, revision }
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");         // debounced
  const [article, setArticle] = useState(topicId ? { id: topicId, section: sectionIndex } : null);
  const input = useRef(null), body = useRef(null), panel = useRef(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const help = await import("../../lib/help.js");
      const topics = help.visible(await help.loadTopics(lang), level);
      const revision = await help.helpRevision();
      if (live) setLib({ help, topics, index: help.buildIndex(topics, lang), revision });
    })();
    return () => { live = false; };
  }, [lang, level]);

  useEffect(() => { const id = setTimeout(() => setQuery(q), 110); return () => clearTimeout(id); }, [q]);
  useEffect(() => { if (!article) input.current?.focus(); }, [article]);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); article && !topicId ? setArticle(null) : onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [article, topicId, onClose]);

  const results = useMemo(() => (lib && query.trim() ? lib.help.search(lib.index, lib.topics, query, lang, page) : null), [lib, query, lang, page]);
  const forPage = lib ? lib.topics.filter(x => x.pages.includes(page)) : [];
  const suggestions = (forPage.length ? forPage : lib?.topics || []).flatMap(x => x.questions.map(qq => ({ q: qq, topic: x }))).slice(0, 6);
  const current = article && lib ? lib.topics.find(x => x.id === article.id) : null;

  // Article opened at a section: scroll to it and make it flash
  useEffect(() => {
    if (!current || !body.current) return;
    const el = body.current.querySelector(`[data-sec="${article.section}"]`);
    if (el && article.section > 0) { el.scrollIntoView({ block: "start" }); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
    else body.current.scrollTop = 0;
  }, [current, article]);

  const ask = text => { setQ(text); setQuery(text); setArticle(null); };
  const openAt = (id, section) => setArticle({ id, section });

  return (
    <>
      <div className="help-backdrop" onClick={onClose} />
      <aside className="help-panel" role="dialog" aria-modal="true" aria-label={t("Aide")} ref={panel} dir={i18n.dir?.(lang)}>
        <div className="help-head">
          {article
            ? <button type="button" className="help-back" onClick={() => setArticle(null)}>{i18n.dir?.(lang) === "rtl" ? "→" : "←"} {t("Retour")}</button>
            : <span className="help-title"><span className="help-dot" aria-hidden="true">?</span>{t("Aide")}</span>}
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>

        {!article && (
          <div className="help-search">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input ref={input} type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Posez votre question…")}
                   aria-label={t("Posez votre question…")} enterKeyHint="search"
                   onKeyDown={e => { if (e.key === "Enter" && results?.[0]) openAt(results[0].topic.id, results[0].topic.sections.indexOf(results[0].section)); }} />
            {q && <button type="button" className="help-clear" onClick={() => ask("")} aria-label={t("Effacer")}>✕</button>}
          </div>
        )}

        <div className="help-body" ref={body}>
          {!lib && <p className="muted help-pad">{t("Chargement…")}</p>}

          {lib && current && (
            <article className="help-article">
              <h2>{current.title}</h2>
              {current.sections.map((s, i) => (
                <section key={i} data-sec={i} className="help-sec">
                  <h3>{s.heading}</h3>
                  <div dangerouslySetInnerHTML={{ __html: lib.help.mdToHtml(s.body) }} />
                </section>
              ))}
            </article>
          )}

          {lib && !current && results && (
            results.length
              ? <ul className="help-results">
                  {results.map((r, i) => (
                    <li key={i}>
                      <button type="button" onClick={() => openAt(r.topic.id, r.topic.sections.indexOf(r.section))}>
                        <span className="help-crumb">{r.topic.title}</span>
                        <strong>{r.section.heading}</strong>
                        <span className="help-snip" dangerouslySetInnerHTML={{ __html: lib.help.snippet(r.section, r.matched, lang) }} />
                      </button>
                    </li>
                  ))}
                </ul>
              : <p className="muted help-pad">{t("Aucune rubrique ne correspond. Essayez d’autres mots.")}</p>
          )}

          {lib && !current && !results && (
            <>
              {suggestions.length > 0 && <>
                <h4 className="help-h4">{t("Questions fréquentes")}</h4>
                <div className="help-chips">
                  {suggestions.map((s, i) => <button key={i} type="button" className="help-chip" onClick={() => ask(s.q)}>{s.q}</button>)}
                </div>
              </>}
              <h4 className="help-h4">{t("Toutes les rubriques")}</h4>
              <ul className="help-topics">
                {lib.topics.map(x => (
                  <li key={x.id}>
                    <button type="button" className={x.pages.includes(page) ? "here" : ""} onClick={() => openAt(x.id, 0)}>
                      <span>{x.title}</span><small>{x.sections.map(s => s.heading).join(" · ")}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {lib?.revision && <div className="help-foot muted">{t("Aide à jour pour la version {{v}}", { v: lib.revision })} · <kbd>?</kbd> · <kbd>Esc</kbd></div>}
      </aside>
    </>
  );
}
