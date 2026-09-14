import { redirect } from "next/navigation";

/**
 * Settings root — only Notifications exists today, so redirect there.
 * When more sections land (Profile, Data, Danger zone) turn this into a
 * proper sub-nav landing.
 */
export default function SettingsIndex() {
  redirect("/settings/notifications");
}
