import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale, lang } from "../../i18n/index.js";

// Administration → "Base de données et application" (V0.5.3): read only.
const fmtBytes = b => {
  if (b == null) return "—";
  const [k, m, g] = lang() === "fr" ? ["Ko", "Mo", "Go"] : ["KB", "MB", "GB"];
  const n = (v, d) => v.toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
  return b >= 1073741824 ? `${n(b / 1073741824, 2)} ${g}` : b >= 1048576 ? `${n(b / 1048576, 1)} ${m}` : `${n(Math.max(1, Math.round(b / 1024)), 0)} ${k}`;
};
const PAGE = 50;

export default function SystemAdmin() {
  const { t } = useTranslation();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [table, setTable] = useState(null);      // selected table id
  const [sort, setSort] = useState({ by: "bytes", dir: "desc" });   // V0.8.103: tables sorted by size, biggest first
  const load = () => { setError(""); api("/api/admin/system").then(setInfo).catch(e => setError(e.message)); };
  useEffect(load, []);

  if (error) return <p className="error">{error}</p>;
  if (!info) return <p className="muted">{t("Chargement…")}</p>;
  const fmtDate = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) : "—");
  const dur = s => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? t("{{d}} j {{h}} h", { d, h }) : h ? t("{{h}} h {{m}} min", { h, m }) : t("{{m}} min", { m }); };
  // V0.8.95: provider from the database address; no gauge when the storage limit is unknown (DB_STORAGE_LIMIT_MB unset)
  const limit = info.db.limitBytes;
  const used = limit ? info.db.bytes / limit : null;
  const level = used == null ? null : used >= 0.9 ? "critical" : used >= 0.7 ? "warning" : "good";
  const levelText = { good: t("Marge confortable"), warning: t("À surveiller"), critical: t("Presque plein") }[level];
  const provName = { neon: "Neon", layerbase: "Layerbase", local: t("PostgreSQL local"), hosted: t("PostgreSQL hébergé") }[info.db.provider] || info.db.provider;
  const totalRows = info.tables.reduce((s, x) => s + x.rows, 0);
  const approx = info.tables.some(x => x.approx);
  // V0.8.103: share of each table (and of each schema) in the space taken by all the tables
  const tablesBytes = info.tables.reduce((s, x) => s + x.bytes, 0);
  const share = b => (tablesBytes ? b / tablesBytes : 0);
  const pct = r => (r <= 0 ? "0 %" : r < 0.001 ? "< 0,1 %".replace(",", (0.1).toLocaleString(locale()).slice(1, 2))
    : `${(r * 100).toLocaleString(locale(), { maximumFractionDigits: 1 })} %`);
  const schemas = [...info.tables.reduce((m, x) => {
    const g = m.get(x.schema) || { schema: x.schema, tables: 0, bytes: 0 };
    g.tables++; g.bytes += x.bytes; return m.set(x.schema, g);
  }, new Map()).values()].sort((a, b) => b.bytes - a.bytes);
  const KEYS = { name: x => x.id, rows: x => x.rows, bytes: x => x.bytes, share: x => x.bytes };
  const sorted = [...info.tables].sort((a, b) => {
    const ka = KEYS[sort.by](a), kb = KEYS[sort.by](b);
    const c = typeof ka === "string" ? ka.localeCompare(kb) : ka - kb;
    return (sort.dir === "asc" ? c : -c) || a.id.localeCompare(b.id);
  });
  const sortBy = by => setSort(s => s.by === by ? { by, dir: s.dir === "asc" ? "desc" : "asc" } : { by, dir: by === "name" ? "asc" : "desc" });
  const Th = ({ by, num, children }) => (
    <th className={num ? "num" : undefined} aria-sort={sort.by === by ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="th-sort" onClick={() => sortBy(by)}>{children}
        <span aria-hidden="true" className="th-arrow">{sort.by === by ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</span></button>
    </th>
  );
  const Bar = ({ r }) => <span className="sys-bar" aria-hidden="true"><span style={{ width: `${Math.max(r > 0 ? 1 : 0, Math.min(100, r * 100))}%` }} /></span>;
  const split = x => t("Données : {{data}} · Index : {{index}} · Autres (textes longs, cartes d’espace) : {{other}}",
    { data: fmtBytes(x.dataBytes), index: fmtBytes(x.indexBytes), other: fmtBytes(x.otherBytes) });

  return (
    <div className="sys">
      <div className="sys-grid">
        <div className="card">
          <h2>{t("Base de données")} <span className="muted small">· {provName}</span></h2>
          {limit ? <>
            <div className="gauge" role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={info.db.bytes}
                 aria-label={t("Espace utilisé")}>
              <div className={`gauge-fill ${level}`} style={{ width: `${Math.min(100, Math.max(1, used * 100))}%` }} />
            </div>
            <p className="sys-big"><bdi dir="ltr"><b>{fmtBytes(info.db.bytes)}</b> <span className="muted">/ {fmtBytes(limit)} · {(used * 100).toLocaleString(locale(), { maximumFractionDigits: 1 })} %</span></bdi></p>
            <p className={`status-line ${level}`}><span aria-hidden="true">{level === "good" ? "✓" : level === "warning" ? "!" : "✕"}</span> {levelText} —{" "}
              {t("{{free}} disponibles (limite {{limit}}, {{provider}}).", { free: fmtBytes(Math.max(0, limit - info.db.bytes)), limit: fmtBytes(limit), provider: provName })}</p>
          </> : <>
            <p className="sys-big"><bdi dir="ltr"><b>{fmtBytes(info.db.bytes)}</b></bdi></p>
            <p className="muted small">{t("Limite de stockage non renseignée : ajouter DB_STORAGE_LIMIT_MB (en Mo, selon l’offre de l’hébergeur) dans les variables de Render pour afficher la jauge.")}</p>
          </>}
          <dl className="kv">
            <dt>{t("Base")}</dt><dd dir="ltr">{info.db.name} · PostgreSQL {info.db.postgres}</dd>
            <dt>{t("Tables")}</dt><dd>{info.tables.length} · {t("{{n}} lignes", { n: (approx ? "≈ " : "") + totalRows.toLocaleString(locale()) })}</dd>
            {info.db.schemas?.length > 0 && <><dt>{t("Schémas")}</dt><dd dir="ltr">{info.db.schemas.join(", ")}</dd></>}
          </dl>
          {info.db.provider === "neon" && <Official title={t("Chiffres officiels Neon")} data={info.neon} hint={t("Ajouter NEON_API_KEY et NEON_PROJECT_ID dans les variables de Render pour les afficher.")}>
            {n => (<>
              <dt>{t("Stockage facturé")}</dt><dd>{fmtBytes(n.storageBytes)}</dd>
              <dt>{t("Calcul ce mois-ci")}</dt><dd>{n.computeSeconds != null ? dur(n.computeSeconds) : "—"}</dd>
              <dt>{t("Transfert de données")}</dt><dd>{fmtBytes(n.transferBytes)}</dd>
              <dt>{t("Période")}</dt><dd>{fmtDate(n.periodStart)} → {fmtDate(n.periodEnd)}</dd>
            </>)}
          </Official>}
        </div>

        <div className="card">
          <h2>{t("Application")} <span className="muted small">· {info.app.onRender ? "Render" : t("serveur local")}</span></h2>
          <p className="status-line good"><span aria-hidden="true">✓</span> {t("En ligne")} — {t("version {{v}}", { v: info.app.version })}</p>
          <dl className="kv">
            <dt>{t("Démarrée")}</dt><dd>{fmtDate(info.app.startedAt)} ({t("depuis {{d}}", { d: dur(info.app.uptimeSeconds) })})</dd>
            <dt>{t("Mémoire")}</dt><dd>{fmtBytes(info.app.memoryMb * 1048576)} {info.app.onRender && <span className="muted">/ {fmtBytes(512 * 1048576)}</span>}</dd>
            <dt>Node.js</dt><dd dir="ltr">{info.app.node}</dd>
            {info.app.service && <><dt>{t("Service")}</dt><dd dir="ltr">{info.app.service}{info.app.region ? ` · ${info.app.region}` : ""}</dd></>}
            {info.app.commit && <><dt>{t("Commit déployé")}</dt><dd dir="ltr"><a href={`https://github.com/kamelgazzah/ydna/commit/${info.app.commit}`} target="_blank" rel="noreferrer">{info.app.commit}</a></dd></>}
            <dt>{t("Environnement")}</dt><dd dir="ltr">{info.app.env}</dd>
          </dl>
          <p className="muted small">{t("Offre gratuite Render : mise en veille après 15 min sans visite (réveil en 30 à 60 s), 750 h d’exécution par mois, 512 Mo de mémoire.")}</p>
          {info.app.deploysUrl && <p className="small"><a className="link" href={info.app.deploysUrl} target="_blank" rel="noopener noreferrer">{t("État des déploiements sur Render")} ↗</a></p>}
          <Official title={t("Dernier déploiement (Render)")} data={info.render} hint={t("Ajouter RENDER_API_KEY dans les variables de Render pour l’afficher.")}
            setup={<RenderSetup url={info.app.deploysUrl} />}>
            {r => (<>
              <dt>{t("État")}</dt><dd>{r.status === "live" ? "✓ " + t("en ligne") : r.status}</dd>
              <dt>{t("Date")}</dt><dd>{fmtDate(r.finishedAt || r.createdAt)}</dd>
              <dt>{t("Commit")}</dt><dd dir="ltr">{r.commit} {r.message && <span className="muted">· {r.message}</span>}</dd>
            </>)}
          </Official>
          <button className="btn btn-ghost btn-sm" onClick={load}>{t("Actualiser")}</button>
        </div>
      </div>

      {info.seeds?.length > 0 && (
        <div className="card">
          <h2>{t("Migrations de données")}</h2>
          <p className="muted small">{t("Imports uniques exécutés au démarrage de l’application. Une migration bloquée n’a rien modifié ; elle est retentée à chaque démarrage.")}</p>
          <ul className="sys-seeds">
            {info.seeds.map(s => {
              const lvl = s.status === "applied" ? "good" : s.status === "pending" ? "warning" : "critical";
              const label = { applied: t("Appliquée"), blocked: t("Bloquée"), failed: t("En échec"), pending: t("En attente") }[s.status] || s.status;
              return (
                <li key={s.id}>
                  <p className={`status-line ${lvl}`}><span aria-hidden="true">{lvl === "good" ? "✓" : lvl === "warning" ? "!" : "✕"}</span>{" "}
                    <b>{label}</b>{s.appliedAt && <> — {fmtDate(s.appliedAt)}</>}</p>
                  <div><span dir="ltr" className="muted small">{s.id}</span> · {s.description}</div>
                  {s.reason && s.status !== "applied" && <div className="small error">{s.reason}</div>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="card">
        <div className="sys-head">
          <h2>{t("Tables")}</h2>
          <a className="btn btn-primary btn-sm" href="/api/admin/system/export" download>{t("Exporter toutes les tables (ZIP)")}</a>
        </div>
        <p className="muted small">{t("Lecture seule. Les colonnes secrètes (mots de passe, jetons, secrets) sont masquées ●●● à l’écran et dans l’export. Le ZIP contient un fichier CSV par table (séparateur « ; », s’ouvre dans Excel) et un fichier JSON. Ce n’est pas une sauvegarde restaurable : voir pg_dump dans le manuel technique.")}{" "}
          {t("Les tables de plus de 200 000 lignes sont comptées par estimation (≈) et laissées hors de l’export.")}</p>
        <p className="muted small">{t("Taille sur le disque de chaque table, index compris, et sa part dans l’ensemble des tables ({{total}}). La différence avec la taille de la base ({{db}}) correspond aux tables internes de PostgreSQL. Une place libérée (lignes supprimées) n’est rendue qu’après le nettoyage automatique de PostgreSQL.", { total: fmtBytes(tablesBytes), db: fmtBytes(info.db.bytes) })}</p>
        <h3 className="sys-sub">{t("Par schéma")}</h3>
        <div className="table-scroll">
          <table className="table sys-tables sys-schemas">
            <thead><tr><th>{t("Schéma")}</th><th className="num">{t("Tables")}</th><th className="num">{t("Taille")}</th><th className="num">{t("% du total")}</th></tr></thead>
            <tbody>
              {schemas.map(g => (
                <tr key={g.schema}>
                  <td dir="ltr">{g.schema}</td>
                  <td className="num">{g.tables.toLocaleString(locale())}</td>
                  <td className="num">{fmtBytes(g.bytes)}</td>
                  <td className="num sys-share"><Bar r={share(g.bytes)} /> <bdi dir="ltr">{pct(share(g.bytes))}</bdi></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3 className="sys-sub">{t("Par table")}</h3>
        <div className="table-scroll">
          <table className="table sys-tables">
            <thead><tr><Th by="name">{t("Table")}</Th><Th by="rows" num>{t("Lignes")}</Th><Th by="bytes" num>{t("Taille")}</Th><Th by="share" num>{t("% du total")}</Th></tr></thead>
            <tbody>
              {sorted.map(x => (
                <tr key={x.id} className={table === x.id ? "sel" : ""}>
                  <td><button className="link-btn" onClick={() => setTable(table === x.id ? null : x.id)} dir="ltr"><span className="muted">{x.schema}.</span>{x.name}</button></td>
                  <td className="num" title={x.approx ? t("Estimation (table trop grande pour un comptage exact)") : undefined}>{x.approx ? "≈ " : ""}{x.rows.toLocaleString(locale())}</td>
                  <td className="num" title={x.dataBytes != null ? split(x) : undefined}>{fmtBytes(x.bytes)}</td>
                  <td className="num sys-share"><Bar r={share(x.bytes)} /> <bdi dir="ltr">{pct(share(x.bytes))}</bdi></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {table && <TableData id={table} onClose={() => setTable(null)} />}
    </div>
  );
}

function Official({ title, data, hint, setup, children }) {
  const { t } = useTranslation();
  const [how, setHow] = useState(false);
  return (
    <details className="sys-official">
      <summary>{title}</summary>
      {!data?.configured ? <>
          <p className="muted small">{t("Non configuré.")} {hint}{setup && <> <button type="button" className="link-btn" aria-expanded={how} onClick={() => setHow(!how)}>{how ? t("Masquer") : t("Comment configurer ?")}</button></>}</p>
          {how && setup}
        </>
        : data.error ? <p className="error small">{data.error}</p>
          : <dl className="kv">{children(data)}</dl>}
    </details>
  );
}

function TableData({ id, onClose }) {
  const { t } = useTranslation();
  const [offset, setOffset] = useState(0);
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { setOffset(0); }, [id]);
  useEffect(() => {
    setD(null); setError("");
    api(`/api/admin/system/tables/${encodeURIComponent(id)}?offset=${offset}&limit=${PAGE}`).then(setD).catch(e => setError(e.message));
  }, [id, offset]);
  const cell = v => {
    if (v === null || v === undefined) return <span className="muted">∅</span>;
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return <span title={s.length > 80 ? s : undefined}>{s.length > 80 ? s.slice(0, 79) + "…" : s}</span>;
  };
  const total = d?.table.rows || 0;
  return (
    <div className="card" id="sys-data">
      <div className="sys-head">
        <h2 dir="ltr">{id}</h2>
        <div className="actions">
          {d?.table.approx ? <span className="muted small">{t("Table trop grande pour l’export : utiliser pg_dump.")}</span>
            : <a className="btn btn-ghost btn-sm" href={`/api/admin/system/export?table=${encodeURIComponent(id)}&format=csv`} download>{t("Exporter cette table (CSV)")}</a>}
          <button className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {!d ? !error && <p className="muted">{t("Chargement…")}</p> : (
        <>
          <p className="muted small">{t("Lignes {{a}} à {{b}} sur {{n}}", { a: total ? offset + 1 : 0, b: Math.min(offset + PAGE, total), n: total })}</p>
          <div className="table-scroll sys-data" dir="ltr">
            <table className="table">
              <thead><tr>{d.columns.map(c => <th key={c.name} title={c.type}>{c.name}</th>)}</tr></thead>
              <tbody>
                {d.rows.map((r, i) => <tr key={i}>{d.columns.map(c => <td key={c.name}>{cell(r[c.name])}</td>)}</tr>)}
                {!d.rows.length && <tr><td colSpan={d.columns.length} className="muted">{t("Table vide.")}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="actions">
            <button className="btn btn-ghost btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>{t("‹ Précédent")}</button>
            <button className="btn btn-ghost btn-sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>{t("Suivant ›")}</button>
          </div>
        </>
      )}
    </div>
  );
}

// V0.8.8 — step by step: show the last Render deploy here (RENDER_API_KEY; RENDER_SERVICE_ID is given by Render)
function RenderSetup({ url }) {
  const { t } = useTranslation();
  return (
    <div className="sys-setup small">
      <ol>
        <li>{t("Ouvrez Render (dashboard.render.com), cliquez sur votre avatar en haut à droite puis sur « Account Settings ».")}</li>
        <li>{t("Dans la section « API Keys », cliquez sur « Create API Key », nommez-la « SmartDNA », puis copiez la clé : Render ne l’affiche qu’une fois.")}</li>
        <li>{t("Ouvrez le service de l’application")} {url && <a className="link" href={url.replace(/\/events$/, "/env")} target="_blank" rel="noopener noreferrer">({t("lien direct")} ↗)</a>} {t("puis le menu « Environment ».")}</li>
        <li>{t("Cliquez sur « Add Environment Variable » : clé RENDER_API_KEY, valeur = la clé copiée. Enregistrez (« Save Changes ») : Render redéploie l’application en 2 à 3 minutes.")}</li>
        <li>{t("Rien d’autre à saisir : Render fournit lui-même RENDER_SERVICE_ID à l’application.")}</li>
        <li>{t("Après le redéploiement, revenez ici et cliquez sur « Actualiser ».")}</li>
      </ol>
      <p className="warn">🔒 {t("Cette clé donne accès à tout votre compte Render : ne la mettez que dans les variables de Render, jamais dans le code, un fichier ou un message.")}</p>
    </div>
  );
}
