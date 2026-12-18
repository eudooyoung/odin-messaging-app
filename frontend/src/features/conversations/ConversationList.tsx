import { useInfiniteQuery } from "@tanstack/react-query";
import { NavLink } from "react-router";
import { Avatar } from "@/components/Avatar.tsx";
import { UserFacingErrorMessage } from "@/components/UserFacingErrorMessage.tsx";
import {
  CONVERSATIONS_QUERY_ERROR_MESSAGE,
  conversationsQueryOptions,
} from "./conversationsQuery.ts";

const LOAD_MORE_CONVERSATIONS_ERROR_MESSAGE = "Failed to load more conversations";

export function ConversationList() {
  const {
    data,
    isPending,
    isError,
    error,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useInfiniteQuery(conversationsQueryOptions);
  const conversations = data?.pages.flatMap((page) => page.conversations);

  if (isPending) {
    return (
      <p className="font-body text-sm text-neutral-500" role="status">
        Loading conversations...
      </p>
    );
  }

  if (isError && !isFetchNextPageError) {
    return (
      <div className="flex h-full items-center justify-center px-4 py-3 text-center font-body text-sm text-danger-700">
        <UserFacingErrorMessage error={error} fallbackMessage={CONVERSATIONS_QUERY_ERROR_MESSAGE} />
      </div>
    );
  }

  if (!conversations) {
    return null;
  }

  if (conversations.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-neutral-300 px-4 py-6 text-center text-sm text-neutral-500">
        No conversations yet
      </p>
    );
  }

  return (
    <>
      <ul className="flex flex-col divide-y divide-neutral-200 overflow-hidden rounded-lg border border-neutral-200 bg-white">
        {conversations.map((conversation) => (
          <li
            className="[&:first-child>a]:rounded-t-lg [&:last-child>a]:rounded-b-lg"
            key={conversation.id}
          >
            <NavLink
              className={({ isActive }) =>
                `group grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-1.5 gap-y-1 py-3 pr-1.5 pl-3 transition-colors focus-visible:bg-primary-50 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none focus-visible:ring-inset ${isActive ? "bg-primary-50 ring-1 ring-primary-200 ring-inset" : "hover:bg-primary-50/50"}`
              }
              end
              to={`/conversations/${conversation.id}`}
            >
              <span className="row-span-2 self-center">
                <Avatar size={40} thumbnailUrl={conversation.otherUser.thumbnailUrl} />
              </span>
              <h2 className="min-w-0 truncate font-heading text-sm font-semibold text-neutral-900">
                {conversation.otherUser.displayName}
              </h2>
              <time
                className="text-xs whitespace-nowrap text-neutral-500"
                dateTime={conversation.lastActivityAt}
              >
                {new Date(conversation.lastActivityAt).toLocaleString()}
              </time>
              {conversation.lastMessage ? (
                <p className="col-span-2 min-w-0 truncate text-sm text-neutral-600">
                  {conversation.lastMessage.content}
                </p>
              ) : (
                <p className="col-span-2 min-w-0 truncate text-sm text-neutral-400">
                  No messages yet
                </p>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      {isFetchNextPageError && (
        <p className="mt-3 text-sm text-danger-700" role="alert">
          {LOAD_MORE_CONVERSATIONS_ERROR_MESSAGE}
        </p>
      )}
      {hasNextPage && (
        <button
          className="mt-3 w-full rounded-md border border-primary-600 px-4 py-2 text-sm font-semibold text-primary-700 transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-400"
          type="button"
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          Load more
        </button>
      )}
    </>
  );
}
