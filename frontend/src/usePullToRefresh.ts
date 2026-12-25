import { RefObject, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { SharedValue, useSharedValue, withTiming } from "react-native-reanimated";

export const PULL_THRESHOLD = 70;

// Web has no native pull-to-refresh on scroll views: track touch pulls (and trackpad/wheel
// overscroll at the top on desktop) and call onRefresh once the pull passes the threshold.
export function usePullToRefresh(listRef: RefObject<any>, onRefresh: () => Promise<unknown>): { pull: SharedValue<number>; refreshing: boolean } {
  const pull = useSharedValue(0);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node: HTMLElement | undefined = listRef.current?.getScrollableNode?.();
    if (!node) return;
    node.style.overscrollBehaviorY = "contain";
    let startY: number | null = null;
    let running = false;
    let wheel = 0;
    let wheelTimer: ReturnType<typeof setTimeout> | undefined;

    const run = async () => {
      if (running) return;
      running = true;
      setRefreshing(true);
      pull.value = withTiming(PULL_THRESHOLD, { duration: 120 });
      try {
        await refresh.current();
      } finally {
        running = false;
        setRefreshing(false);
        pull.value = withTiming(0, { duration: 220 });
      }
    };
    const onStart = (e: TouchEvent) => {
      startY = node.scrollTop <= 0 && !running ? e.touches[0].clientY : null;
    };
    const onMove = (e: TouchEvent) => {
      if (startY == null) return;
      const d = e.touches[0].clientY - startY;
      if (d <= 0 || node.scrollTop > 0) {
        pull.value = 0;
        return;
      }
      if (e.cancelable) e.preventDefault();
      pull.value = Math.min(d * 0.5, PULL_THRESHOLD * 1.6);
    };
    const onEnd = () => {
      if (startY == null) return;
      startY = null;
      if (pull.value >= PULL_THRESHOLD) run();
      else pull.value = withTiming(0, { duration: 180 });
    };
    const onWheel = (e: WheelEvent) => {
      if (running || node.scrollTop > 0 || e.deltaY >= 0) {
        wheel = 0;
        return;
      }
      wheel += -e.deltaY;
      pull.value = Math.min(wheel * 0.35, PULL_THRESHOLD * 1.2);
      clearTimeout(wheelTimer);
      if (wheel * 0.35 >= PULL_THRESHOLD) {
        wheel = 0;
        run();
      } else {
        wheelTimer = setTimeout(() => {
          wheel = 0;
          if (!running) pull.value = withTiming(0, { duration: 180 });
        }, 250);
      }
    };
    node.addEventListener("touchstart", onStart, { passive: true });
    node.addEventListener("touchmove", onMove, { passive: false });
    node.addEventListener("touchend", onEnd);
    node.addEventListener("touchcancel", onEnd);
    node.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      clearTimeout(wheelTimer);
      node.removeEventListener("touchstart", onStart);
      node.removeEventListener("touchmove", onMove);
      node.removeEventListener("touchend", onEnd);
      node.removeEventListener("touchcancel", onEnd);
      node.removeEventListener("wheel", onWheel);
    };
  }, [listRef, pull]);

  return { pull, refreshing };
}
