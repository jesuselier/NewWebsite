"use client";

import { Component, type ReactNode } from "react";

/** One tile's fault stays in that tile: the rest of the screen goes on. `note`: what the line is called where it stands. */
export default class Safe extends Component<{ note?: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return <><p className={this.props.note ?? "tm-note"}>This didn&rsquo;t load.</p><button type="button" className="btn-out" onClick={() => this.setState({ broken: false })}>Try again</button></>;
  }
}
