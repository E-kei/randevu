import React, { createContext, useContext, useEffect, useState } from "react";

import { storage } from "@/src/utils/storage";
import { typewriterPalette, TypewriterColor } from "@/src/theme";

const KEY = "typewriter_color";

type Ctx = { typewriterColor: TypewriterColor; setTypewriterColor: (c: TypewriterColor) => void };
const SettingsCtx = createContext<Ctx>({ typewriterColor: "standard", setTypewriterColor: () => {} });

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [typewriterColor, setColor] = useState<TypewriterColor>("standard");
  useEffect(() => {
    storage.secureGet(KEY, "standard" as string).then((v) => {
      if (v && v in typewriterPalette) setColor(v as TypewriterColor);
    });
  }, []);
  const setTypewriterColor = (c: TypewriterColor) => {
    setColor(c);
    storage.secureSet(KEY, c);
  };
  return <SettingsCtx.Provider value={{ typewriterColor, setTypewriterColor }}>{children}</SettingsCtx.Provider>;
}

export const useSettings = () => useContext(SettingsCtx);
