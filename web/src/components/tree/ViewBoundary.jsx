import { Component } from "react";
import { tr } from "../../i18n/index.js";
import { isStaleChunk, reloadOnce } from "../../lib/staleReload.js";
import WebglHelp, { isWebglError } from "../WebglHelp.jsx";

// A failing view (e.g. WebGL unavailable for the 3D galaxy) must not blank the whole page.
export default class ViewBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  // V0.8.38: a view of the previous version (page open during a deployment) → reload once to get the new version
  componentDidCatch(error) { if (isStaleChunk(error)) reloadOnce(); }
  componentDidUpdate(prev) { if (prev.view !== this.props.view && this.state.error) this.setState({ error: null }); }
  render() {
    if (this.state.error && isStaleChunk(this.state.error)) {
      return (
        <div className="card">
          <p>{tr("Une nouvelle version de SmartDNA est en ligne : rechargez la page pour afficher cette vue.")}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => location.reload()}>{tr("Recharger la page")}</button>
        </div>
      );
    }
    if (this.state.error && isWebglError(this.state.error)) return <WebglHelp what={tr("Cette vue")} />;   // V0.9.9
    if (this.state.error) {
      return (
        <div className="card">
          <p className="error">{tr("Cette vue n’a pas pu s’afficher sur cet appareil ({{msg}}).", { msg: String(this.state.error.message || this.state.error) })}</p>
          <p className="muted small">{tr("Choisissez une autre vue ci-dessus.")}</p>
        </div>
      );
    }
    return this.props.children;
  }
}
