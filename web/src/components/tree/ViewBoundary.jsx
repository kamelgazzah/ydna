import { Component } from "react";

// A failing view (e.g. WebGL unavailable for the 3D galaxy) must not blank the whole page.
export default class ViewBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prev) { if (prev.view !== this.props.view && this.state.error) this.setState({ error: null }); }
  render() {
    if (this.state.error) {
      return (
        <div className="card">
          <p className="error">Cette vue n’a pas pu s’afficher sur cet appareil ({String(this.state.error.message || this.state.error)}).</p>
          <p className="muted small">Choisissez une autre vue ci-dessus.</p>
        </div>
      );
    }
    return this.props.children;
  }
}
