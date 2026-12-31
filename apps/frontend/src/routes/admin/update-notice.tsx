import { Link } from '@tanstack/react-router';
import { Copy } from 'lucide-react';
import type { LatestRelease, ReleaseSince, VersionStatus } from '@quiz-dock/contracts';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Markdown } from '@/components/markdown';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { appConfig } from '@/config';
import { docsLink } from '@/lib/feedback';
import { useReadOperation } from './admin-api';

/** The upgrade without the `quizdock` script: docker run, Compose by hand, Portainer, Render. */
const OTHER_WAYS = 'operator/upgrade/#installed-another-way';

/** The version hidden in this browser, until a newer one is out. */
const HIDDEN_KEY = 'qd-admin-update-hidden';

function hiddenVersion(): string | null {
  try {
    return localStorage.getItem(HIDDEN_KEY);
  } catch {
    return null;
  }
}

/** The notice in a line: the release out, how far behind it the server is, the fixes that adds up to. */
export function updateMessage(
  { latest, since }: Pick<VersionStatus, 'latest' | 'since'>,
  t: TFunction<'admin'>,
): string {
  const fixes = since.reduce((n, r) => n + r.security.length + r.fixes.length, 0);
  return [
    t('update.security', { version: latest?.version }),
    t('update.behind', { count: since.length }),
    ...(fixes ? [t('update.fixes', { count: fixes })] : []),
  ].join(' · ');
}

/**
 * A security fix is out (`UPDATE_CHECK`): above every page of the administration
 * until this browser hides it. Any other update waits on the Versions page.
 */
export function SecurityNotice() {
  const { t } = useTranslation('admin');
  const status = useReadOperation('version.check').data?.data;
  const [hidden, setHidden] = useState(hiddenVersion);
  const latest = status?.latest;
  if (!status?.securityUpdate || !latest || hidden === latest.version) return null;

  const hide = () => {
    setHidden(latest.version);
    try {
      localStorage.setItem(HIDDEN_KEY, latest.version);
    } catch {
      // private window, storage blocked: hidden for this visit
    }
  };

  return (
    <Notice role="status">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-medium">{updateMessage(status, t)}</p>
        <Link to="/admin/versions" className="underline underline-offset-4">
          {t('health.version.details')}
        </Link>
        <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={hide}>
          {t('update.hide')}
        </Button>
      </div>
    </Notice>
  );
}

/**
 * How to install the newer release: the command to run on the server — the web
 * installs nothing —, and what to read before. The command is the `quizdock`
 * script's: the server cannot tell how it was installed, so the guide to the
 * other ways is always offered.
 */
export function UpdateDetails({ latest, since }: { latest: LatestRelease; since: ReleaseSince[] }) {
  const { t } = useTranslation('admin');
  const [copied, setCopied] = useState(false);
  const otherWays = docsLink(appConfig.feedbackUrl, OTHER_WAYS);
  const command = `./quizdock upgrade ${latest.version}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // No clipboard (plain http): the command stays selectable.
    }
  };

  return (
    <div className="flex flex-col gap-2 text-sm">
      {/* The release's own words, as written in its notes: plain, in their language. */}
      {latest.announcement ? <p className="break-words">{latest.announcement}</p> : null}
      <p className="text-muted-foreground">{t('update.command')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="bg-background max-w-full overflow-x-auto rounded-sm border px-2 py-1 text-xs select-all">
          {command}
        </code>
        <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
          <Copy aria-hidden className="size-4" />
          {copied ? t('update.copied') : t('update.copy')}
        </Button>
      </div>
      <p className="text-muted-foreground">
        {t('update.does')}
        {otherWays ? (
          <>
            {' '}
            <a
              href={otherWays}
              target="_blank"
              rel="noopener noreferrer"
              className="text-foreground underline underline-offset-4"
            >
              {t('update.otherWays')}
            </a>
          </>
        ) : null}
      </p>
      {since.some((r) => r.upgrading.length) ? (
        <>
          <h3 className="font-medium">{t('update.upgrading')}</h3>
          {/* An upgrade takes every release skipped: what each says, under its number. */}
          {since
            .filter((release) => release.upgrading.length)
            .map((release) => (
              <div key={release.version}>
                <h4 className="font-medium tabular-nums">{release.version}</h4>
                <ul className="flex list-disc flex-col gap-0.5 pl-5">
                  {release.upgrading.map((item) => (
                    <li key={item} className="break-words">
                      <Markdown profile="inline">{item}</Markdown>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </>
      ) : null}
    </div>
  );
}
