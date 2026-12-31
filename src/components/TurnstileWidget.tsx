"use client";

import { useEffect, useRef } from "react";
import Script from "next/script";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: Record<string, string | boolean>,
  ) => string;
  remove?: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export function TurnstileWidget({
  siteKey,
  formType,
  fitContainer = false,
}: {
  siteKey: string;
  formType: string;
  fitContainer?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    let pollId: number | null = null;
    let currentSize: "normal" | "compact" | null = null;
    const container = containerRef.current;
    const getSize = () => fitContainer && container && container.clientWidth < 300 ? "compact" : "normal";

    const stopPolling = () => {
      if (pollId !== null) {
        window.clearInterval(pollId);
        pollId = null;
      }
    };

    const renderWidget = () => {
      if (
        isCancelled ||
        widgetIdRef.current ||
        !containerRef.current ||
        !window.turnstile?.render
      ) {
        return;
      }

      containerRef.current.innerHTML = "";

      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: "light",
        ...(fitContainer ? { size: getSize() } : {}),
      });
      currentSize = getSize();

      stopPolling();
    };

    renderWidget();

    window.addEventListener("turnstile-ready", renderWidget);

    if (!widgetIdRef.current) {
      pollId = window.setInterval(renderWidget, 250);
    }

    // Refit only when the container crosses the supported widget width.
    // A widget that still fits keeps its existing verification token.
    const observer = fitContainer && container && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => {
          if (isCancelled || !widgetIdRef.current || currentSize === getSize() || !window.turnstile?.remove) return;
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
          renderWidget();
        })
      : null;
    if (observer && container) observer.observe(container);

    return () => {
      isCancelled = true;
      observer?.disconnect();

      window.removeEventListener("turnstile-ready", renderWidget);

      stopPolling();

      if (widgetIdRef.current) {
        window.turnstile?.remove?.(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [formType, siteKey, fitContainer]);

  return (
    <>
      <Script
        id="cloudflare-turnstile-api"
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => {
          window.dispatchEvent(new Event("turnstile-ready"));
        }}
      />

      <div
        ref={containerRef}
        data-turnstile-form={formType}
        className="min-h-[65px] min-w-0"
      />
    </>
  );
}
