"use client";

import { useEffect } from "react";
import { useApp } from "@/store/app";

const TYPING = "input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select, [contenteditable]";

/** Ctrl+Z and Ctrl+Shift+Z while building; space and arrows for the player. */
export function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest?.(TYPING) || document.querySelector("dialog[open]")) return;
      const app = useApp.getState();
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (command && (key === "z" || key === "y")) {
        event.preventDefault();
        if (key === "y" || event.shiftKey) app.redo();
        else app.undo();
        if (app.view !== "build") app.ensureRecording();
        return;
      }
      if (app.view !== "exercise" || command || event.altKey || !app.recording) return;
      // Buttons, nodes and the slider have their own use for these keys.
      if (target.closest?.("button, a, summary, input, .react-flow__node, .react-flow__edge")) return;
      if (event.key === " ") app.setPlaying(!app.playing);
      else if (event.key === "ArrowRight") app.seek(app.recording.cursor + 1);
      else if (event.key === "ArrowLeft") app.seek(app.recording.cursor - 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
