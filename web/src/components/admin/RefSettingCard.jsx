// V0.8.139 — Administration → Phylogénie: « 🧭 Arbre de référence »: the whole tree (FTDNA by default, or YFull) used to place
// the haplogroups written in the kits, to classify the sub-groups and to build « Y entier »; the other whole tree is the
// second chance. FTDNA serves a tree only when its part of the FTDNA tree was read to the end. Server: position.js.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";

const WHY = { pref: "arbre préféré", fallback: "l’arbre préféré ne couvre pas encore cette racine", auto: "plus grand arbre contenant la racine", manual: "choisi pour cet arbre" };   // i18n
const NAME = { ftdna: "FTDNA", yfull: "YFull" };
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function RefSettingCard() {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [choice, setChoice] = useState("ftdna");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api("/api/phylo/reference").then(r => { setD(r); setChoice(r.source); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const save = async () => {
    setError(""); setMsg(""); setBusy(true);
    try {
      await api("/api/phylo/reference", { method: "PUT", body: { source: choice } });
      setMsg(t("Réglage enregistré : les positions des haplogroupes sont recalculées. Pour la prédiction, reconstruisez « Y entier » sur l’arbre de référence, mettez-le en service, puis republiez."));
      await load();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const has = k => d?.whole?.some(w => w.kind === k);
  const trees = (d?.trees || []).filter(x => !x.self);
  return (
    <div className="card ref-card">
      <h2>🧭 {t("Arbre de référence")} <HelpLink topic="admin-phylogenie" section={7} /></h2>
      <p className="muted small">{t("L’arbre complet qui sert à rattacher les haplogroupes écrits dans les kits à une branche, à classer les sous-groupes et à construire le prédicteur « Y entier ». L’autre arbre complet sert de second recours : un haplogroupe inconnu de la référence y est cherché, puis placé à la branche correspondante la plus proche. L’arbre FTDNA ne sert de référence à un arbre que si sa partie FTDNA a été balayée jusqu’au bout (balayage terminé depuis sa racine ou au-dessus) ; sinon YFull est utilisé.")}</p>
      <fieldset className="ref-choice">
        <legend className="small">{t("Arbre préféré")}</legend>
        <label className="check"><input type="radio" name="ref-src" checked={choice === "ftdna"} onChange={() => setChoice("ftdna")} /> {t("FTDNA (par défaut) — YFull là où FTDNA n’a pas encore été balayé")}</label>
        <label className="check"><input type="radio" name="ref-src" checked={choice === "yfull"} onChange={() => setChoice("yfull")} /> {t("YFull — FTDNA en second recours")}</label>
      </fieldset>
      {d && <p className="small muted">{[!has("ftdna") && t("Arbre FTDNA pas encore créé."), !has("yfull") && t("Arbre YFull complet pas encore importé.")].filter(Boolean).join(" ")}
        {d.at && <> {t("Modifié le {{d}} par {{who}}.", { d: fmt(d.at), who: d.by })}</>}</p>}
      <div className="actions"><button type="button" className="btn btn-primary btn-sm ref-save" disabled={busy || !d || choice === d.source} onClick={save}>{t("Enregistrer")}</button></div>
      {msg && <p className="success small" role="status">{msg}</p>}
      {error && <p className="error">{t(error)}</p>}
      {trees.length > 0 && <div className="table-scroll"><table className="table small ref-table">
        <thead><tr><th>{t("Arbre")}</th><th>{t("Référence utilisée")}</th><th>{t("Pourquoi")}</th><th>{t("Second recours")}</th></tr></thead>
        <tbody>{trees.map(x => (
          <tr key={x.slug}>
            <td><Link className="link-btn" to={`/ysnp/${encodeURIComponent(x.slug)}`}><bdi dir="ltr">{x.root}</bdi></Link></td>
            <td>{x.ref ? <><b>{x.whole ? NAME[x.whole] : <bdi dir="ltr">{x.refRoot}</bdi>}</b></> : <span className="muted">{x.mode === "none" ? t("désactivé") : t("aucun")}</span>}</td>
            <td className="muted">{x.why ? t(WHY[x.why]) : ""}</td>
            <td>{x.second ? NAME[d.whole.find(w => w.slug === x.second)?.kind] || x.second : ""}</td>
          </tr>))}</tbody>
      </table></div>}
    </div>
  );
}
