import { Download, ExternalLink, Flag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ActionAnchor } from '@/components/list-actions';
import type { MenuEntry } from '@/components/more-menu';

/**
 * Where a community quiz or selection comes from: its file to keep (a selection has none), and its
 * folder in its author's collection.
 */
export function StoreLinks({ entry }: { entry: { page: string | null; download?: string } }) {
  const { t } = useTranslation(['store', 'editor']);
  return (
    <>
      {entry.download ? (
        <ActionAnchor
          label={t('editor:qtiExport.download')}
          icon={Download}
          href={entry.download}
        />
      ) : null}
      {entry.page ? (
        <ActionAnchor
          label={t('community.source', { source: entry.page.replace(/^https?:\/\//, '') })}
          icon={ExternalLink}
          href={entry.page}
        />
      ) : null}
    </>
  );
}

/** Reporting it to its store, which names where. */
export function useReportEntry(): (reportUrl: string | null) => MenuEntry | null {
  const { t } = useTranslation('store');
  return (reportUrl) =>
    reportUrl
      ? {
          label: t('community.report'),
          icon: Flag,
          onClick: () => window.open(reportUrl, '_blank', 'noopener,noreferrer'),
        }
      : null;
}
