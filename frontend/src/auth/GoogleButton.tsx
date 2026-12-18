import { useEffect, useRef } from "react";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";

const gisSrc = "https://accounts.google.com/gsi/client";

interface GoogleIdentity {
  initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

let gisLoading: Promise<GoogleIdentity> | null = null;

function loadGis() {
  gisLoading ??= new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = gisSrc;
    script.async = true;
    script.onload = () => {
      const identity = window.google?.accounts.id;
      if (identity) resolve(identity);
      else reject(new Error("Google Identity Services did not register window.google"));
    };
    script.onerror = () => reject(new Error(`failed to load ${gisSrc}`));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    gisLoading = null;
    throw error;
  });
  return gisLoading;
}

interface GoogleButtonProps {
  onCredential: (credential: string) => void;
  onLoadError: (message: string) => void;
}

function GisButton({ clientId, onCredential, onLoadError }: GoogleButtonProps & { clientId: string }) {
  const slot = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onCredential, onLoadError });

  useEffect(() => {
    callbacks.current = { onCredential, onLoadError };
  }, [onCredential, onLoadError]);

  useEffect(() => {
    let live = true;
    loadGis()
      .then((identity) => {
        if (!live || !slot.current) return;
        identity.initialize({ client_id: clientId, callback: (response) => callbacks.current.onCredential(response.credential) });
        identity.renderButton(slot.current, { type: "standard", text: "signin_with", locale: "ko", width: 320 });
      })
      .catch((error: unknown) => {
        console.error(error);
        if (live) callbacks.current.onLoadError("Google 로그인 버튼을 불러오지 못했습니다. ID 로그인을 쓰거나 잠시 뒤 다시 시도하세요");
      });
    return () => {
      live = false;
    };
  }, [clientId]);

  return <div ref={slot} className="flex min-h-10 justify-center" aria-label="Google 계정으로 로그인" />;
}

export function GoogleButton(props: GoogleButtonProps) {
  const clientId: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "").trim();
  if (clientId === "") {
    return (
      <Button className="min-h-10 gap-2" disabled>
        Google 계정으로 로그인 <Badge>준비 중</Badge>
      </Button>
    );
  }
  return <GisButton clientId={clientId} {...props} />;
}
