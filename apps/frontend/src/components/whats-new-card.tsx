import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getMeControllerGetPreferencesQueryKey,
  meControllerUpdatePreferences,
  useMeControllerGetPreferences,
  useMeControllerWhatsNew,
} from '@/api/generated/me/me';
import { Button, buttonVariants } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { cn } from '@/lib/utils';

/**
 * What the release this instance runs brought, until the account closes it: on
 * the hosts' dashboard and above the administration. The server shows it only to
 * an account that was there before the release (`GET /me/whats-new`); closing it
 * is remembered with the account (`whatsNewSeen`), so it stays closed everywhere.
 */
export function WhatsNewCard({ className }: { className?: string }) {
  const { t } = useTranslation('common');
  const queryClient = useQueryClient();
  const news = useMeControllerWhatsNew({ query: { staleTime: 60 * 60_000, retry: false } }).data
    ?.data.news;
  const prefs = useMeControllerGetPreferences({ query: { retry: false } });
  const [closed, setClosed] = useState<string | null>(null);
  // Nothing shows before the preferences say it was not closed already.
  if (!news || !prefs.data || prefs.data.data.whatsNewSeen === news.version) return null;
  if (closed === news.version) return null;

  const close = () => {
    setClosed(news.version);
    void meControllerUpdatePreferences({ whatsNewSeen: news.version })
      .then(() =>
        queryClient.invalidateQueries({ queryKey: getMeControllerGetPreferencesQueryKey() }),
      )
      .catch(() => undefined);
  };

  return (
    <Notice
      tone="info"
      role="status"
      className={className}
      icon={<Sparkles aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="font-medium">{t('whatsNew.title', { version: news.version })}</p>
        {/* The release's own words, as written in its notes: plain, in their language. */}
        {news.announcement ? <p className="break-words">{news.announcement}</p> : null}
        {news.highlights.length ? (
          <ul className="flex list-disc flex-col gap-0.5 pl-5">
            {news.highlights.map((h) => (
              <li key={`${h.lead}${h.text}`} className="break-words">
                {h.lead ? <span className="font-medium">{h.lead}</span> : null}
                {h.lead && h.text ? ' ' : null}
                {h.text}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-1">
          {news.url ? (
            <a
              href={news.url}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
            >
              {t('whatsNew.notes')}
              <ExternalLink aria-hidden className="size-4" />
            </a>
          ) : null}
          <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={close}>
            {t('close')}
          </Button>
        </div>
      </div>
    </Notice>
  );
}
