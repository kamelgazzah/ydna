import { Component } from "react";
import { tr } from "../../i18n/index.js";

// A failing view (e.g. WebGL unavailable for the 3D galaxy) must not blank the whole page.
export default class ViewBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prev) { if (prev.view !== this.props.view && this.state.error) this.setState({ error: null }); }
  render() {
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
