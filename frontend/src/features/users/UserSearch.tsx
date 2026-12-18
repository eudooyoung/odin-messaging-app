import { useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Avatar } from "@/components/Avatar.tsx";
import { UserFacingErrorMessage } from "@/components/UserFacingErrorMessage.tsx";
import { userProfileQueryOptions } from "./userProfileQuery.ts";
import type { UserSearchResult } from "./user.type.ts";
import { USERS_QUERY_ERROR_MESSAGE, usersQueryOptions } from "./usersQuery.ts";

const USER_SEARCH_LISTBOX_ID = "user-search-results";
const RECENT_USERS_STORAGE_KEY = "messaging-app:recent-users";
const MAX_RECENT_USERS = 5;
const getUserSearchOptionId = (index: number) => `user-search-option-${index}`;

type RecentUser = Pick<UserSearchResult, "handle" | "displayName">;

const isRecentUser = (value: unknown): value is RecentUser => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const user = value as Record<string, unknown>;

  return typeof user.handle === "string" && typeof user.displayName === "string";
};

const loadRecentUsers = (): RecentUser[] => {
  try {
    const storedUsers = localStorage.getItem(RECENT_USERS_STORAGE_KEY);
    if (!storedUsers) {
      return [];
    }

    const parsedUsers: unknown = JSON.parse(storedUsers);

    return Array.isArray(parsedUsers)
      ? parsedUsers
          .filter(isRecentUser)
          .slice(0, MAX_RECENT_USERS)
          .map(({ handle, displayName }) => ({ handle, displayName }))
      : [];
  } catch {
    return [];
  }
};

const storeRecentUsers = (users: RecentUser[]) => {
  try {
    localStorage.setItem(RECENT_USERS_STORAGE_KEY, JSON.stringify(users));
  } catch {
    return;
  }
};

function RecentUserAvatar({ handle }: { handle: string }) {
  const { data: profile } = useQuery({ ...userProfileQueryOptions(handle), enabled: false });
  return <Avatar size={24} thumbnailUrl={profile?.thumbnailUrl ?? null} />;
}

export function UserSearch() {
  const [query, setQuery] = useState("");
  const [recentUsers, setRecentUsers] = useState<RecentUser[]>(loadRecentUsers);
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const userSearchRef = useRef<HTMLElement>(null);
  const searchQuery = query.trim();
  const hasQuery = searchQuery.length > 0;
  const navigate = useNavigate();
  const {
    data: users,
    isPending,
    isError,
    error,
  } = useQuery({
    ...usersQueryOptions(searchQuery),
    enabled: hasQuery,
  });
  const hasUsers = !isPending && !isError && Boolean(users?.length);
  const showEmptyState = !isPending && !isError && users?.length === 0;
  const visibleUsers = hasQuery ? users : recentUsers;
  const hasVisibleUsers = hasQuery ? hasUsers : recentUsers.length > 0;
  const activeOption = visibleUsers?.[activeOptionIndex];
  const isListboxOpen = isDropdownOpen && hasVisibleUsers;
  const isSearchPanelOpen =
    isDropdownOpen &&
    (hasQuery ? isPending || isError || showEmptyState || hasUsers : recentUsers.length > 0);

  useEffect(() => {
    optionRefs.current[activeOptionIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeOptionIndex]);

  useEffect(() => {
    if (!isDropdownOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const isClickOutsideUserSearch =
        event.target instanceof Node && !userSearchRef.current?.contains(event.target);
      if (isClickOutsideUserSearch) {
        setIsDropdownOpen(false);
        setActiveOptionIndex(-1);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);

    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isDropdownOpen]);

  const selectUser = ({ handle, displayName }: RecentUser) => {
    const updatedRecentUsers = [
      { handle, displayName },
      ...recentUsers.filter((recentUser) => recentUser.handle !== handle),
    ].slice(0, MAX_RECENT_USERS);

    setRecentUsers(updatedRecentUsers);
    storeRecentUsers(updatedRecentUsers);
    setIsDropdownOpen(false);
    setActiveOptionIndex(-1);
    navigate(`/users/${encodeURIComponent(handle)}`);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && visibleUsers?.length) {
      event.preventDefault();
      setIsDropdownOpen(true);
      setActiveOptionIndex((currentIndex) => Math.min(currentIndex + 1, visibleUsers.length - 1));
      return;
    }

    if (event.key === "ArrowUp" && activeOptionIndex > 0) {
      event.preventDefault();
      setActiveOptionIndex((currentIndex) => currentIndex - 1);
      return;
    }

    if (event.key === "Escape" && isDropdownOpen) {
      event.preventDefault();
      setIsDropdownOpen(false);
      setActiveOptionIndex(-1);
      return;
    }

    if (event.key === "Enter" && activeOption) {
      event.preventDefault();
      selectUser(activeOption);
    }
  };

  return (
    <section ref={userSearchRef} className="flex w-full min-w-0 flex-col gap-2">
      <label className="text-sm font-medium text-neutral-700" htmlFor="user-search">
        Search users
      </label>
      <div className="relative">
        <input
          aria-activedescendant={
            activeOption ? getUserSearchOptionId(activeOptionIndex) : undefined
          }
          aria-autocomplete="list"
          aria-controls={USER_SEARCH_LISTBOX_ID}
          aria-expanded={isSearchPanelOpen}
          className={`w-full border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 transition outline-none placeholder:text-neutral-400 focus:border-primary-500 focus:ring-1 focus:ring-primary-200 ${isSearchPanelOpen ? "rounded-t-md rounded-b-none" : "rounded-md"}`}
          id="user-search"
          role="combobox"
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveOptionIndex(-1);
            setIsDropdownOpen(event.target.value.trim().length > 0 || recentUsers.length > 0);
          }}
          onFocus={() => {
            if (!hasQuery && recentUsers.length > 0) {
              setIsDropdownOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
        />

        {isSearchPanelOpen && (
          <div className="absolute top-full right-0 left-0 z-20 max-h-60 overflow-y-auto rounded-t-none rounded-b-md border border-t-0 border-neutral-200 bg-white shadow-lg">
            {hasQuery && isPending && (
              <p className="px-3 py-2 text-sm text-neutral-500" role="status">
                Searching users...
              </p>
            )}

            {hasQuery && isError && (
              <div className="bg-danger-50 px-3 py-2 text-sm text-danger-700 [&>p]:m-0">
                <UserFacingErrorMessage error={error} fallbackMessage={USERS_QUERY_ERROR_MESSAGE} />
              </div>
            )}

            {hasQuery && showEmptyState && (
              <p className="px-3 py-2 text-sm text-neutral-500">No users found</p>
            )}

            {isListboxOpen && (
              <ul id={USER_SEARCH_LISTBOX_ID} role="listbox">
                {visibleUsers?.map((user, index) => (
                  <li key={user.handle} role="presentation">
                    <button
                      aria-label={`${user.displayName} @${user.handle}`}
                      aria-selected={activeOptionIndex === index}
                      className={`flex w-full min-w-0 items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:outline-none focus-visible:ring-inset ${activeOptionIndex === index ? "bg-neutral-100" : ""}`}
                      id={getUserSearchOptionId(index)}
                      ref={(option) => {
                        optionRefs.current[index] = option;
                      }}
                      role="option"
                      tabIndex={-1}
                      type="button"
                      onClick={() => selectUser(user)}
                    >
                      {hasQuery ? (
                        <Avatar size={24} thumbnailUrl={users?.[index]?.thumbnailUrl ?? null} />
                      ) : (
                        <RecentUserAvatar handle={user.handle} />
                      )}
                      <span
                        className={`min-w-0 truncate text-sm font-medium transition-colors ${activeOptionIndex === index ? "text-primary-600" : "text-neutral-900"}`}
                      >
                        {user.displayName}
                      </span>
                      <span className="min-w-0 truncate text-xs text-neutral-500">
                        @{user.handle}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
