import { createContext, use, useMemo, type ReactNode } from "react";

/**
 * The few words the components say themselves, such as a dialog's close
 * button. The app passes them in its people's language; English is only
 * the fallback of a component used outside it.
 */
type UiText = {
  close: string;
  loading: string;
  /** Asked where a dialog is left with what was typed in it. */
  discardAsk: string;
  discard: string;
  keepEditing: string;
};

const UiTextContext = createContext<UiText>({
  close: "Close",
  loading: "Loading",
  discardAsk: "Discard what you typed?",
  discard: "Discard",
  keepEditing: "Keep editing",
});

export function UiTextProvider(props: UiText & { children: ReactNode }) {
  const { close, loading, discardAsk, discard, keepEditing } = props;
  const value = useMemo(
    () => ({ close, loading, discardAsk, discard, keepEditing }),
    [close, loading, discardAsk, discard, keepEditing],
  );
  return <UiTextContext value={value}>{props.children}</UiTextContext>;
}

export function useUiText(): UiText {
  return use(UiTextContext);
}
