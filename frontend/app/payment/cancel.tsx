import React from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";

import { fonts, makeStyles, spacing } from "@/src/theme";
import { Button, StackHeader } from "@/src/components/ui";

export default function PaymentCancel() {
  const styles = useStyles();
  const router = useRouter();
  return (
    <View style={styles.root}>
      <StackHeader title="Payment" />
      <View style={styles.body} testID="payment-cancelled">
        <Text style={styles.title}>Checkout cancelled</Text>
        <Text style={styles.text}>Nothing was charged.</Text>
        <Button testID="payment-cancel-back-store" label="Back to store" onPress={() => router.replace("/store")} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xl },
  title: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface },
  text: { fontFamily: fonts.body, fontSize: 15, color: c.onSurfaceSecondary },
}));
