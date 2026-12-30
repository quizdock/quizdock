import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@/components/ui/button';

/**
 * Where a community quiz or selection comes from: its folder in its author's collection, its file to
 * keep (a selection has none), and how to report it.
 */
export function StoreLinks({
  entry,
}: {
  entry: { page: string | null; reportUrl: string | null; download?: string };
}) {
  const { t } = useTranslation(['store', 'editor']);
  const outside = { target: '_blank', rel: 'noopener noreferrer' };
  return (
    <>
      {entry.download ? (
        <a
          href={entry.download}
          {...outside}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <Download aria-hidden className="size-4" />
          {t('editor:qtiExport.download')}
        </a>
      ) : null}
      {entry.page ? (
        <a href={entry.page} {...outside} className="break-all underline">
          {t('community.source', { source: entry.page.replace(/^https?:\/\//, '') })}
        </a>
      ) : null}
      {entry.reportUrl ? (
        <a href={entry.reportUrl} {...outside} className="underline">
          {t('community.report')}
        </a>
      ) : null}
    </>
  );
}
