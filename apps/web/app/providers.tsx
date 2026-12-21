import { QueryClientProvider } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { AriaLocaleProvider, UiTextProvider } from "@anygriddb/ui";
import { useLingui } from "@lingui/react/macro";
import { toast, Toaster } from "sonner";
import { useInstanceIdentity } from "../components/brand/instance-mark";
import { useInstanceTab } from "../lib/page-tab";
import { ErrorBoundary } from "../components/shell/error-boundary";
import { useErrorText } from "../lib/errors";
import { I18nProvider, useLocale } from "../lib/i18n";
import { ThemeProvider, useTheme } from "../lib/theme";
import {
  createClient,
  queryClient,
  trpc,
  TRPCProvider,
  useTRPC,
} from "../lib/trpc";
import { intlLocale } from "../lib/format";
import { languageToTell, useSession } from "../lib/session";
import { sayUncaughtRefusals } from "../lib/uncaught-refusals";

/**
 * The words the shared components say, in the person's language: ours,
 * and React Aria's own (a calendar's buttons, a list's name), which also
 * write dates and numbers as that language does.
 */
function UiTexts({ children }: { children: ReactNode }) {
  const { t } = useLingui();
  const { locale } = useLocale();
  return (
    <AriaLocaleProvider locale={intlLocale(locale)}>
      <UiTextProvider
        close={t`Close`}
        loading={t`Loading`}
        discardAsk={t`Discard what you typed?`}
        discard={t`Discard`}
        keepEditing={t`Keep editing`}
      >
        {children}
      </UiTextProvider>
    </AriaLocaleProvider>
  );
}

/** Applies the instance's default language until the person picks one. */
function InstanceLocale() {
  const api = useTRPC();
  const { adoptDefault } = useLocale();
  const instance = useQuery({
    ...api.auth.instance.queryOptions(),
    staleTime: 5 * 60_000,
  });
  const fallback = instance.data?.defaultLocale;
  useEffect(() => {
    if (fallback) adoptDefault(fallback);
  }, [fallback, adoptDefault]);
  return null;
}

/**
 * Tells the server the language the person reads the app in, once the
 * session is known and whenever it changes (ADR 0219): what is mailed to
 * them is written in it. A language not kept is tried again next time,
 * and said to nobody.
 */
function AccountLocale() {
  const api = useTRPC();
  const { locale } = useLocale();
  const told = languageToTell(useSession().data, locale);
  useEffect(() => {
    if (!told) return;
    trpc.auth.setLanguage
      .mutate({ locale: told })
      .then(() =>
        queryClient.invalidateQueries({
          queryKey: api.session.current.queryKey(),
        }),
      )
      .catch(() => undefined);
  }, [api, told]);
  return null;
}

/** The browser's tab carries the instance's name (ADR 0072). */
function InstanceTitle() {
  useInstanceTab(useInstanceIdentity().name);
  return null;
}

/**
 * A call to the server that failed where no code said so is said here,
 * once per sentence while it shows: a change sent from a button whose
 * refusal, or a connection lost, otherwise left the page as if nothing
 * had been asked.
 */
function UncaughtRefusals() {
  const errorText = useErrorText();
  useEffect(
    () =>
      sayUncaughtRefusals(window, (cause) => {
        const text = errorText(cause);
        toast.error(text, { id: text });
      }),
    [errorText],
  );
  return null;
}

/** Toasts in the app's theme, which may differ from the system's. */
function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster richColors closeButton position="bottom-right" theme={theme} />
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [trpcClient] = useState(() => createClient());
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <ThemeProvider>
          <I18nProvider>
            <ErrorBoundary>
              <InstanceLocale />
              <AccountLocale />
              <InstanceTitle />
              <UncaughtRefusals />
              <UiTexts>{children}</UiTexts>
              <ThemedToaster />
            </ErrorBoundary>
          </I18nProvider>
        </ThemeProvider>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
