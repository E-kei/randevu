import React, { useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, View, ViewToken } from "react-native";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/src/toast";
import { useAuth } from "@/src/auth";
import { usePullToRefresh } from "@/src/usePullToRefresh";
import { PullIndicator } from "@/src/components/PullIndicator";

import { api, NewsItem, Post } from "@/src/api";
import { VisibleContext } from "@/src/visibility";
import { fonts, spacing, useTheme } from "@/src/theme";
import { PostCard } from "@/src/components/PostCard";
import { Button, EmptyState, SkeletonCard } from "@/src/components/ui";
import { AdSlot } from "@/src/components/AdSlot";
import { NewsCard } from "@/src/components/NewsCard";

const PAGE = 20;
const AD_EVERY = 5; // a sponsored card after every 5 posts
const NEWS_EVERY = 6; // a news headline after the 3rd post of every 6
const HOT_EVERY = 7; // a trending post after the 5th post of every 7

type Props = {
  params: Record<string, string>;
  header?: React.ReactElement;
  empty: { icon: string; title: string; text: string; action?: React.ReactNode };
  variant?: "feed" | "thread";
  bottomPad: number;
  testID?: string;
  ads?: boolean;
  trending?: boolean;
};

export function FeedList({ params, header, empty, variant = "feed", bottomPad, testID, ads = false, trending = false }: Props) {
  // Home feed also mixes in headlines from the player's chosen news topics (general news when none are picked).
  const { user } = useAuth();
  const qc = useQueryClient();
  const topics = (user?.news_topics ?? []).join(",");
  const news = useQuery({ queryKey: ["news-feed", topics], queryFn: () => api<NewsItem[]>(`/news-feed?topics=${encodeURIComponent(topics)}`), enabled: ads, staleTime: 10 * 60000 });
  const hotQ = useQuery({ queryKey: ["posts", { sort: "top", hot: "1" }], queryFn: () => api<Post[]>("/posts?sort=top&limit=12"), enabled: trending, staleTime: 5 * 60000 });
  const newsAt = (index: number) => (ads && (index + 1) % NEWS_EVERY === 3 ? news.data?.[Math.floor(index / NEWS_EVERY) % (news.data?.length || 1)] : undefined);
  const { colors } = useTheme();
  const qs = new URLSearchParams(params).toString();
  const q = useInfiniteQuery({
    queryKey: ["posts", params],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Post[]>(`/posts?${qs}&limit=${PAGE}&skip=${pageParam}`),
    getNextPageParam: (last, all) => (last.length < PAGE ? undefined : all.length * PAGE),
  });
  const posts = q.data?.pages.flat() ?? [];
  const ids = new Set(posts.map((p) => p.id));
  const trendingPosts = (hotQ.data ?? []).filter((p) => p.like_count + p.comment_count > 0).slice(0, 6);
  const hotIds = new Set(trendingPosts.map((p) => p.id));
  const hot = trendingPosts.filter((p) => !ids.has(p.id));
  const hotAt = (index: number) => (trending && (index + 1) % HOT_EVERY === 5 ? hot[Math.floor(index / HOT_EVERY)] : undefined);
  const [visible, setVisible] = useState<Set<string>>(() => new Set());
  const hotRef = useRef(hotAt);
  hotRef.current = hotAt;
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    // A row's inserted trending post counts as visible along with the row itself.
    const hotIds = viewableItems.map((v) => (v.index != null ? hotRef.current(v.index)?.id : undefined)).filter(Boolean) as string[];
    setVisible(new Set([...viewableItems.map((v) => String(v.key)), ...hotIds]));
  }).current;
  const viewConfig = useRef({ itemVisiblePercentThreshold: 35 }).current;
  const listRef = useRef<FlatList<Post>>(null);
  const toast = useToast();
  const refreshAll = async () => {
    const fresh = ads ? api<NewsItem[]>(`/news-feed?topics=${encodeURIComponent(topics)}&fresh=1`).then((d) => qc.setQueryData(["news-feed", topics], d)) : null;
    const [p] = await Promise.allSettled([q.refetch(), fresh, trending ? hotQ.refetch() : null]);
    // The list keeps showing what it had; say so when the refresh itself failed.
    if (p.status === "rejected" || (p.status === "fulfilled" && p.value.isError && posts.length > 0)) toast("Couldn't refresh. Check your connection and try again.", { type: "error" });
  };
  const ptr = usePullToRefresh(listRef, refreshAll);

  return (
    <VisibleContext.Provider value={visible}>
    <View style={{ flex: 1, overflow: "hidden" }}>
    <PullIndicator pull={ptr.pull} spinning={ptr.refreshing} />
    <FlatList
      ref={listRef}
      testID={testID}
      data={posts}
      keyExtractor={(p) => p.id}
      onViewableItemsChanged={onViewable}
      viewabilityConfig={viewConfig}
      renderItem={({ item, index }) => (
        <>
          <PostCard post={item} index={index} variant={variant} hot={trending && hotIds.has(item.id)} />
          {hotAt(index) ? <PostCard key={hotAt(index)!.id} post={hotAt(index)!} index={index} hot /> : null}
          {newsAt(index) ? <NewsCard item={newsAt(index)!} testID={`feed-news-${index}`} /> : null}
          {ads && (index + 1) % AD_EVERY === 0 && index < posts.length - 1 ? <AdSlot placement="feed" testID={`feed-ad-${index}`} /> : null}
        </>
      )}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingTop: variant === "thread" ? 0 : spacing.sm, paddingBottom: bottomPad }}
      onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
      onEndReachedThreshold={0.4}
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={refreshAll} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      ListEmptyComponent={
        q.isLoading ? (
          <View style={{ paddingTop: spacing.sm }}>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </View>
        ) : q.isError ? (
          <View style={{ alignItems: "center", padding: spacing.xxl, gap: spacing.md }} testID="feed-error">
            <Text style={{ color: colors.error, fontFamily: fonts.bodySemi, textAlign: "center" }}>{(q.error as Error).message}</Text>
            <Button testID="feed-retry-button" label="Retry connection" variant="ghost" onPress={() => q.refetch()} />
          </View>
        ) : (
          <EmptyState testID="feed-empty" icon={empty.icon} title={empty.title} text={empty.text} action={empty.action} />
        )
      }
      ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.brandPrimary} style={{ margin: spacing.lg }} /> : null}
    />
    </View>
    </VisibleContext.Provider>
  );
}
