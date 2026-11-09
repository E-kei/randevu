import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type ToastOpts = { type?: "success" | "error" | "info"; action?: { label: string; onPress: () => void } };
type ToastState = { id: number; message: string } & ToastOpts;

const Ctx = createContext<(message: string, opts?: ToastOpts) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const { colors } = useTheme();

  const show = useCallback((message: string, opts: ToastOpts = {}) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), message, ...opts });
    timer.current = setTimeout(() => setToast(null), opts.action ? 5000 : 2600);
  }, []);

  const tone = toast?.type === "error" ? colors.error : toast?.type === "success" ? colors.success : colors.brandPrimary;

  return (
    <Ctx.Provider value={show}>
      {children}
      {toast && (
        <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + spacing.sm }]}>
          <Animated.View pointerEvents={toast.action ? "auto" : "none"} key={toast.id} entering={FadeInUp.springify()} exiting={FadeOutUp} style={[styles.toast, { borderLeftColor: tone }]} testID="toast-message">
            <Ionicons name={toast.type === "error" ? "alert-circle" : "flash"} size={18} color={tone} />
            <Text style={styles.text}>{toast.message}</Text>
            {toast.action && (
              <Pressable
                testID="toast-action-button"
                onPress={() => {
                  toast.action?.onPress();
                  setToast(null);
                }}
                style={styles.action}
              >
                <Text style={styles.actionText}>{toast.action.label}</Text>
              </Pressable>
            )}
          </Animated.View>
        </View>
      )}
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);

const useStyles = makeStyles((c) => ({
  wrap: { position: "absolute", left: spacing.lg, right: spacing.lg, alignItems: "center" },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: c.surfaceTertiary,
    borderColor: c.borderStrong,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    width: "100%",
  },
  text: { flex: 1, color: c.onSurface, fontFamily: fonts.bodyMedium, fontSize: 14 },
  action: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, minHeight: 32, justifyContent: "center" },
  actionText: { color: c.brandPrimary, fontFamily: fonts.display, fontSize: 15, letterSpacing: 0.5 },
}));
