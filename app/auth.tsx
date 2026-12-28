"use client";
import {
  ClerkFailed,
  ClerkLoading,
  ClerkProvider,
  SignIn,
  SignUp,
  UserButton,
  useAuth,
} from "@clerk/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, connectAuth } from "../lib/api";

type Config = { demo: boolean; publishableKey: string | null };
export function useAuthConfig() {
  const [config, setConfig] = useState<Config>();
  useEffect(() => {
    api<Config>("auth")
      .then(setConfig)
      .catch(() => setConfig({ demo: false, publishableKey: null }));
  }, []);
  return config;
}

function Provider({ pk, children }: { pk: string; children: ReactNode }) {
  return (
    <ClerkProvider
      publishableKey={pk}
      signInUrl="/sign-in/"
      signUpUrl="/sign-up/"
      signInForceRedirectUrl="/?signed-in=1"
      signUpForceRedirectUrl="/?signed-in=1"
      afterSignOutUrl="/"
      appearance={{
        variables: {
          colorPrimary: "#171815",
          fontFamily: "DM Sans Variable, Arial, sans-serif",
          borderRadius: "0.75rem",
        },
      }}
    >
      {children}
    </ClerkProvider>
  );
}

function Session({ ready }: { ready: () => void }) {
  const { isLoaded, userId, getToken, signOut } = useAuth();
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!isLoaded) return;
    // Never leave the previous owner's dashboard in memory across accounts.
    if (previous.current !== undefined && previous.current !== userId) {
      location.replace("/");
      return;
    }
    previous.current = userId;
    const disconnect = connectAuth({ getToken, signOut });
    ready();
    return disconnect;
  }, [isLoaded, userId, getToken, signOut, ready]);
  return userId ? <UserButton /> : null;
}

export function AccountControl({
  pk,
  ready,
}: {
  pk: string;
  ready: () => void;
}) {
  return (
    <Provider pk={pk}>
      <Session ready={ready} />
      <ClerkFailed>
        <a href="/sign-in/">Retry sign-in</a>
      </ClerkFailed>
    </Provider>
  );
}

// Clerk owns the fragment on these two pages. QRpact's dashboard and
// designer keep their existing hash navigation on the home page.
export function AuthPage({ signup = false }: { signup?: boolean }) {
  const config = useAuthConfig();
  const loading = <p role="status">Loading secure sign-in…</p>;
  return (
    <main className="authPage">
      <a className="brand" href="/">
        <img src="/icon.svg" alt="" />
        QRpact
      </a>
      {!config ? (
        loading
      ) : config.publishableKey ? (
        <Provider pk={config.publishableKey}>
          <ClerkLoading>{loading}</ClerkLoading>
          <ClerkFailed>
            <p role="alert">
              Sign-in couldn’t load. Refresh the page or contact support.
            </p>
          </ClerkFailed>
          {signup ? (
            <SignUp routing="hash" signInUrl="/sign-in/" />
          ) : (
            <SignIn routing="hash" signUpUrl="/sign-up/" />
          )}
        </Provider>
      ) : (
        <p role="alert">
          {config.demo
            ? "Use Sign in on the demo homepage."
            : "Sign-in isn’t available yet. You can still create a free static QR code."}
        </p>
      )}
      <small>
        By continuing, you agree to the <a href="/terms/">terms</a> and
        acknowledge the <a href="/privacy/">privacy policy</a>.
      </small>
      <a href="/">← Back to the generator</a>
    </main>
  );
}
