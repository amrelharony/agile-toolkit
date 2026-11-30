"use client";

/**
 * Talk it through: the situation coach on a session about your own
 * situation (the tools plan's phase 3, P3.2's second chain builds it).
 * Until then it renders nothing. The page loads it with next/dynamic and
 * mounts it only on a self session, keyed by the session.
 */

import type { SessionHandle } from "./coaching-handle";

export interface TalkPanelProps {
  /** The session the talk is about: always one about your own situation. */
  handle: SessionHandle;
}

export function TalkPanel(props: TalkPanelProps) {
  void props;
  return null;
}
