import type { Metadata } from "next";
import { APP_PAGES, type AppPage } from "@/lib/appPages";
import Help, { metadata as help } from "../../../(site)/aide/page";
import Terms, { generateMetadata as terms } from "../../../(site)/cgv/page";
import Privacy, { metadata as privacy } from "../../../(site)/confidentialite/page";
import Legal, { metadata as legal } from "../../../(site)/mentions-legales/page";

/** Les vraies pages, sans habillage. On y arrive par /confidentialite?app=1 et les autres (lib/appPages.ts). */
const PAGES: Record<AppPage, { Page: () => React.ReactNode; metadata: Metadata }> = {
  confidentialite: { Page: Privacy, metadata: privacy },
  aide: { Page: Help, metadata: help },
  cgv: { Page: Terms, metadata: terms() },
  "mentions-legales": { Page: Legal, metadata: legal },
};

type Props = { params: Promise<{ page: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => APP_PAGES.map((page) => ({ page }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return PAGES[(await params).page as AppPage].metadata;
}

export default async function InAppPage({ params }: Props) {
  const { Page } = PAGES[(await params).page as AppPage];
  return <Page />;
}
