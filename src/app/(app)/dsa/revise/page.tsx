import { ReviseList } from "./revise-list";

/**
 * Server entry — client wrapper does all the work so revise toggles + solved
 * toggles get the same optimistic behavior as the sheet view. See
 * PROJECT.md §7 for the surfacing rules.
 */
export default function ReviseTodayPage() {
  return <ReviseList />;
}
