// @ts-nocheck
import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en" style={{ height: "100%" }}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no"
        />
        {/*
          Disable body scrolling on web to make ScrollView components work correctly.
          If you want to enable scrolling, remove `ScrollViewStyleReset` and
          set `overflow: auto` on the body style below.
        */}
        <title>Randevu</title>
        <meta name="description" content="Built by gamers. Designed for gamers. Powered by community. Wherever your journey takes you, there’s a place for you at Randevu." />
        <meta property="og:site_name" content="Randevu" />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://www.randevu.host/" />
        <meta property="og:title" content="Randevu" />
        <meta property="og:description" content="Built by gamers. Designed for gamers. Powered by community. Wherever your journey takes you, there’s a place for you at Randevu." />
        <meta property="og:image" content="https://www.randevu.host/og-image.jpg" />
        <meta property="og:image:secure_url" content="https://www.randevu.host/og-image.jpg" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="Randevu — built by gamers, designed for gamers, powered by community" />
        <meta property="og:locale" content="en_US" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Randevu" />
        <meta name="twitter:description" content="Built by gamers. Designed for gamers. Powered by community. Wherever your journey takes you, there’s a place for you at Randevu." />
        <meta name="twitter:image" content="https://www.randevu.host/og-image.jpg" />
        <meta name="twitter:image:alt" content="Randevu — built by gamers, designed for gamers, powered by community" />
        <meta name="theme-color" content="#0A0B0F" />
        {process.env.EXPO_PUBLIC_ADSENSE_CLIENT ? <meta name="google-adsense-account" content={process.env.EXPO_PUBLIC_ADSENSE_CLIENT} /> : null}
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              body > div:first-child { position: fixed !important; top: 0; left: 0; right: 0; bottom: 0; }
              [role="tablist"] [role="tab"] * { overflow: visible !important; }
              [role="heading"], [role="heading"] * { overflow: visible !important; }
            `,
          }}
        />
      </head>
      <body
        style={{
          margin: 0,
          height: "100%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {children}
      </body>
    </html>
  );
}
