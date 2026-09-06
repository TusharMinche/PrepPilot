import { SheetView } from "./sheet-view";

/**
 * Server entry — just passes the slug down. All data fetching happens on
 * the client via tRPC so we get automatic loading + optimistic updates
 * on the checkbox toggles.
 */
export default async function DsaSheetPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <SheetView slug={slug} />;
}
