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
        <title>Randevu · Find your squad, share your plays</title>
        <meta name="description" content="Randevu is the gaming community to share clips, chat in forums, follow esports and gaming news, and find gamers to squad up with." />
        <meta name="theme-color" content="#0A0B0F" />
        <meta property="og:title" content="Randevu" />
        <meta property="og:description" content="Find your squad. Share your plays. The gaming community for clips, forums, esports and LFG." />
        <meta property="og:type" content="website" />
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
