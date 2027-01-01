"use client";

import { Component, type ReactNode } from "react";

/** One tile's fault stays in that tile: the rest of the screen goes on. `note`: what the line is called where it stands. `of`: what it shows; another one starts anew. `box`: a place of its own for the line. */
export default class Safe extends Component<{ note?: string; of?: string; box?: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidUpdate(was: { of?: string }) {
    if (this.state.broken && was.of !== this.props.of) this.setState({ broken: false });
  }
  render() {
    if (!this.state.broken) return this.props.children;
    const { note, box } = this.props;
    const says = <><p className={box ? undefined : (note ?? "tm-note")}>This didn&rsquo;t load.</p><button type="button" className="btn-out" onClick={() => this.setState({ broken: false })}>Try again</button></>;
    return box ? <div className={box}>{says}</div> : says;
  }
}
