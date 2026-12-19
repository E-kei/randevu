import React from "react";
import { Ionicons as BaseIonicons } from "@react-native-vector-icons/ionicons";

import { useScale } from "@/src/scale";

type Props = React.ComponentProps<typeof BaseIonicons>;

// Ionicons that follow the app's display size setting.
export function Ionicons({ size = 24, ...rest }: Props) {
  const scale = useScale();
  return <BaseIonicons {...rest} size={size * scale} />;
}
