import React, { useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, View, ViewToken } from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";

import { api, Post } from "@/src/api";
import { VisibleContext } from "@/src/visibility";
import { fonts, spacing, useTheme } from "@/src/theme";
import { PostCard } from "@/src/components/PostCard";
import { Button, EmptyState, SkeletonCard } from "@/src/components/ui";
import { AdSlot } from "@/src/components/AdSlot";

const PAGE = 20;
const AD_EVERY = 5; // a sponsored card after every 5 posts

type Props = {
  params: Record<string, string>;
  header?: React.ReactElement;
  empty: { icon: string; title: string; text: string; action?: React.ReactNode };
  variant?: "feed" | "thread";
  bottomPad: number;
  testID?: string;
  ads?: boolean;
};

export function FeedList({ params, header, empty, variant = "feed", bottomPad, testID, ads = false }: Props) {
  const { colors } = useTheme();
  const qs = new URLSearchParams(params).toString();
  const q = useInfiniteQuery({
    queryKey: ["posts", params],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Post[]>(`/posts?${qs}&limit=${PAGE}&skip=${pageParam}`),
    getNextPageParam: (last, all) => (last.length < PAGE ? undefined : all.length * PAGE),
  });
  const posts = q.data?.pages.flat() ?? [];
  const [visible, setVisible] = useState<Set<string>>(() => new Set());
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    setVisible(new Set(viewableItems.map((v) => String(v.key))));
  }).current;
  const viewConfig = useRef({ itemVisiblePercentThreshold: 35 }).current;

  return (
    <VisibleContext.Provider value={visible}>
    <FlatList
      testID={testID}
      data={posts}
      keyExtractor={(p) => p.id}
      onViewableItemsChanged={onViewable}
      viewabilityConfig={viewConfig}
      renderItem={({ item, index }) => (
        <>
          <PostCard post={item} index={index} variant={variant} />
          {ads && (index + 1) % AD_EVERY === 0 && index < posts.length - 1 ? <AdSlot placement="feed" testID={`feed-ad-${index}`} /> : null}
        </>
      )}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingTop: variant === "thread" ? 0 : spacing.sm, paddingBottom: bottomPad }}
      onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
      onEndReachedThreshold={0.4}
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => q.refetch()} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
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
    </VisibleContext.Provider>
  );
}
