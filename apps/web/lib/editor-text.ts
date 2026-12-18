import { EditorView } from "@codemirror/view";
import { useEffect, useState, type RefObject } from "react";
import { editorEchoes } from "./editor-echoes";

type Echoes = ReturnType<typeof editorEchoes>;

/**
 * Writes into a code editor the text its page sets (a reset, another
 * action chosen), and not one the editor sent itself, given back late.
 * Returns what the editor's `sendText` notes.
 */
export function useTextFromPage(
  view: RefObject<EditorView | null>,
  value: string,
): Echoes {
  const [echoes] = useState(editorEchoes);
  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const text = echoes.fromPage(value, editor.state.doc.toString());
    if (text === undefined) return;
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: text },
    });
  }, [view, value, echoes]);
  return echoes;
}

/** Sends each change of the editor's text up to its page, noted as sent. */
export function sendText(echoes: Echoes, send: (text: string) => void) {
  return EditorView.updateListener.of((update) => {
    if (!update.docChanged) return;
    const text = update.state.doc.toString();
    echoes.sent(text);
    send(text);
  });
}
