import { useCallback } from "react";
import { Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";

import { Post, postShareUrl } from "@/src/api";
import { useToast } from "@/src/toast";

// Share / copy always use the post's permanent link, never its text.
export function useSharePost() {
  const toast = useToast();
  const copy = useCallback(
    async (post: Post) => {
      try {
        await Clipboard.setStringAsync(postShareUrl(post.id));
        toast("Link copied", { type: "success" });
      } catch {
        toast("Couldn't copy the link", { type: "error" });
      }
    },
    [toast],
  );
  const share = useCallback(
    async (post: Post) => {
      const url = postShareUrl(post.id);
      const nav = (globalThis as any).navigator;
      try {
        if (Platform.OS === "web") {
          if (nav?.share) await nav.share({ url, title: post.title || `@${post.author.username} on Randevu` });
          else await copy(post);
        } else {
          await Share.share(Platform.OS === "ios" ? { url } : { message: url });
        }
      } catch (e: any) {
        if (e?.name !== "AbortError") await copy(post);
      }
    },
    [copy],
  );
  return { share, copy };
}

// Share any Randevu link (profiles, squad invites): native share sheet when available, else copy.
export function useShareLink() {
  const toast = useToast();
  return useCallback(
    async (url: string, title: string, copied = "Link copied") => {
      const nav = (globalThis as any).navigator;
      try {
        if (Platform.OS !== "web") await Share.share(Platform.OS === "ios" ? { url } : { message: url });
        else if (nav?.share) await nav.share({ url, title });
        else {
          await Clipboard.setStringAsync(url);
          toast(copied, { type: "success" });
        }
      } catch (e: any) {
        if (e?.name === "AbortError") return;
        try {
          await Clipboard.setStringAsync(url);
          toast(copied, { type: "success" });
        } catch {
          toast("Couldn't share the link", { type: "error" });
        }
      }
    },
    [toast],
  );
}
