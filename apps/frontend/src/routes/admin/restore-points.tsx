import type { RestorePoint, RestorePointsStatus } from '@quiz-dock/contracts';
import { Archive, Copy, Download, Trash2, TriangleAlert, Undo2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Notice } from '@/components/ui/notice';
import { cn } from '@/lib/utils';
import { useOperationAction } from './use-operation-action';

/** Where a ticket of `restore-points.download` is followed: a plain link, streamed to the disk. */
const downloadUrl = (ticket: string) => `/api/v1/admin/restore-points/download/${ticket}`;

function useFormat() {
  const { i18n } = useTranslation();
  const size = (bytes: number) => {
    const units = ['B', 'kB', 'MB', 'GB', 'TB'];
    let v = bytes;
    let u = 0;
    while (v >= 1000 && u < units.length - 1) {
      v /= 1000;
      u++;
    }
    return `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: u ? 1 : 0 }).format(v)} ${units[u]}`;
  };
  const when = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long', timeStyle: 'short' }).format(
      new Date(iso),
    );
  const day = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(new Date(iso));
  return { size, when, day };
}

/**
 * The Versions page's way back (SPECIFICATIONS-ROLLBACK §7, lot 2): the releases a
 * restore point reaches, and for the one picked what going back loses and the
 * command to run. The administration starts nothing.
 */
export function GoBack({ status }: { status: RestorePointsStatus }) {
  const { t } = useTranslation('admin');
  const { day } = useFormat();
  const [picked, setPicked] = useState(0);
  const [open, setOpen] = useState(false);
  if (status.state === 'standalone') {
    return <p className="text-muted-foreground text-xs">{t('restore.standalone')}</p>;
  }
  if (!status.points.length) {
    return (
      <p className="text-muted-foreground text-xs">
        {status.state === 'off' ? t('restore.off') : t('restore.noneYet')}
      </p>
    );
  }
  const releases = [...new Set(status.points.map((p) => p.release))];
  const point = status.points[Math.min(picked, status.points.length - 1)];
  return (
    <div className="flex flex-col gap-2">
      <h2 className="font-medium">{t('restore.goBack')}</h2>
      <p className="text-muted-foreground text-xs">
        {t('restore.reach', { releases: releases.join(', '), count: releases.length })}
      </p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="restore-target" className="text-muted-foreground">
          {t('restore.release')}
        </label>
        <select
          id="restore-target"
          value={picked}
          onChange={(e) => setPicked(Number(e.target.value))}
          className="border-input bg-background h-8 max-w-full min-w-0 rounded-md border px-2 text-sm"
        >
          {status.points.map((p, i) => (
            <option key={p.name} value={i}>
              {t('restore.option', { release: p.release, date: day(p.takenAt) })}
            </option>
          ))}
        </select>
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Undo2 aria-hidden className="size-4" />
          {t('restore.how')}
        </Button>
      </div>
      <HowBack point={point} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function HowBack({
  point,
  open,
  onClose,
}: {
  point: RestorePoint;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { when } = useFormat();
  const [copied, setCopied] = useState(false);
  const command = `./quizdock rollback ${point.tag}`;
  const s = point.since;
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
    <Modal
      open={open}
      onClose={onClose}
      className="w-full max-w-2xl"
      aria-label={t('restore.backTo', { release: point.release })}
    >
      <div className="flex flex-col gap-3 p-4 text-sm">
        <h2 className="text-base font-medium">{t('restore.backTo', { release: point.release })}</h2>
        <Notice>
          <div className="flex flex-col gap-1">
            <p>
              {t('restore.loses', { date: when(point.takenAt) })}{' '}
              <span className="font-medium">{t('restore.lost')}</span>
            </p>
            <ul className="list-disc pl-5">
              <li>
                {t('restore.since.quizzes', { count: s.quizzesChanged, created: s.quizzesCreated })}
              </li>
              <li>{t('restore.since.sessions', { count: s.sessions })}</li>
              <li>{t('restore.since.accounts', { count: s.accounts })}</li>
              <li>{t('restore.since.media', { count: s.media })}</li>
            </ul>
            <p className="text-muted-foreground text-xs">{t('restore.approximate')}</p>
          </div>
        </Notice>
        <p>{t('restore.onServer')}</p>
        <code className="bg-muted max-w-full overflow-x-auto rounded-md border px-3 py-2 text-xs select-all">
          {command}
        </code>
        <p className="text-muted-foreground text-xs">
          {t('restore.what', { release: point.release })}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
            <Copy aria-hidden className="size-4" />
            {copied ? t('update.copied') : t('restore.copy')}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            {t('common:close')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * The restore points with their sizes and the disk they are on (lot 2), deleted,
 * downloaded and uploaded from here (lot 3). Shown once there is one, or while
 * upgrades keep them.
 */
export function RestorePointsCard({
  status,
  writable,
  className,
}: {
  status: RestorePointsStatus;
  /** `ADMIN_WEB_SCOPE=write`: the instance operations run from the web. */
  writable: boolean;
  className?: string;
}) {
  const { t } = useTranslation('admin');
  const { size, when } = useFormat();
  const action = useOperationAction();
  const [dialog, setDialog] = useState<
    { kind: 'download'; point: RestorePoint } | { kind: 'upload' } | null
  >(null);
  if (status.state === 'standalone' || (status.state === 'off' && !status.points.length))
    return null;
  const used = status.points.reduce((a, p) => a + p.ownBytes, 0);
  const disk = status.disk;
  const pct = (v: number) =>
    disk && disk.totalBytes ? `${((v / disk.totalBytes) * 100).toFixed(2)}%` : '0%';

  const remove = (p: RestorePoint) =>
    void action.act(
      'restore-points.delete',
      { name: p.name },
      {
        title: t('restore.deleteTitle', { date: when(p.takenAt) }),
        description: t(
          status.points.filter((x) => x.release === p.release).length === 1
            ? 'restore.deleteOnly'
            : 'restore.deleteOne',
          { release: p.release, own: size(p.ownBytes), bytes: size(p.bytes) },
        ),
        confirmLabel: t('restore.delete'),
        destructive: true,
      },
    );

  return (
    <section className={cn('flex flex-col gap-3 rounded-lg border p-4', className)}>
      <h2 className="flex flex-wrap items-center justify-between gap-2 font-medium">
        {t('restore.title')}
        <span className="text-muted-foreground rounded-full border px-2 text-xs font-normal">
          {t('restore.kept', { count: status.keep })}
        </span>
      </h2>
      <p className="text-muted-foreground text-xs">{t('restore.intro')}</p>
      {status.points.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground border-b text-left">
                <th className="px-2 py-1.5 font-medium">{t('restore.col.release')}</th>
                <th className="px-2 py-1.5 font-medium">{t('restore.col.taken')}</th>
                <th className="px-2 py-1.5 text-right font-medium">{t('restore.col.size')}</th>
                <th className="px-2 py-1.5 text-right font-medium">{t('restore.col.own')}</th>
                <th className="px-2 py-1.5">
                  <span className="sr-only">{t('restore.col.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {status.points.map((p) => (
                <tr key={p.name} className="border-b">
                  <td className="px-2 py-2 font-medium">{p.release}</td>
                  <td className="px-2 py-2">{when(p.takenAt)}</td>
                  <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">
                    {size(p.bytes)}
                  </td>
                  <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">
                    {size(p.ownBytes)}
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex justify-end gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!writable}
                        onClick={() => setDialog({ kind: 'download', point: p })}
                      >
                        <Download aria-hidden className="size-4" />
                        {t('restore.download')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!writable || action.busy}
                        onClick={() => remove(p)}
                      >
                        <Trash2 aria-hidden className="text-destructive size-4" />
                        {t('restore.delete')}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm">{t('restore.noneYet')}</p>
      )}
      {disk ? (
        <div className="flex flex-col gap-1.5">
          <div
            className="bg-muted flex h-2 overflow-hidden rounded-full"
            role="img"
            aria-label={t('restore.diskLabel', {
              used: size(used),
              free: size(disk.freeBytes),
              total: size(disk.totalBytes),
            })}
          >
            <i
              className="bg-muted-foreground/45 block h-full"
              style={{ width: pct(disk.totalBytes - disk.freeBytes - used) }}
            />
            <i className="bg-primary block h-full" style={{ width: `max(${pct(used)}, 0.4%)` }} />
          </div>
          <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
            <span className="flex items-center gap-1">
              <i className="bg-primary inline-block size-2.5 rounded-sm" />
              {t('restore.legendPoints', { size: size(used) })}
            </span>
            <span className="flex items-center gap-1">
              <i className="bg-muted-foreground/45 inline-block size-2.5 rounded-sm" />
              {t('restore.legendRest')}
            </span>
            <span>
              {t('restore.legendFree', {
                free: size(disk.freeBytes),
                total: size(disk.totalBytes),
              })}
            </span>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!writable}
          onClick={() => setDialog({ kind: 'upload' })}
        >
          <Upload aria-hidden className="size-4" />
          {t('restore.upload')}
        </Button>
        <span className="text-muted-foreground text-xs">{t('restore.uploadHint')}</span>
      </div>
      {!writable ? (
        <p className="text-muted-foreground text-xs">{t('refusals.scope_read')}</p>
      ) : null}
      {action.error && !dialog ? (
        <p className="text-destructive text-sm" role="alert">
          {action.error}
        </p>
      ) : null}
      {action.confirmDialog}
      {dialog?.kind === 'download' ? (
        <DownloadDialog point={dialog.point} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === 'upload' ? (
        <UploadDialog
          freeText={disk ? size(disk.freeBytes) : null}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </section>
  );
}

function DownloadDialog({ point, onClose }: { point: RestorePoint; onClose: () => void }) {
  const { t } = useTranslation('admin');
  const { size, when } = useFormat();
  const action = useOperationAction();
  const download = async () => {
    const result = await action.act(
      'restore-points.download',
      { name: point.name },
      { refresh: false },
    );
    const ticket = (result?.data as { ticket?: string } | undefined)?.ticket;
    if (!ticket) return;
    // A plain link: the browser writes the archive to the disk as it comes.
    const a = document.createElement('a');
    a.href = downloadUrl(ticket);
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      className="w-full max-w-xl"
      aria-label={t('restore.downloadTitle', { date: when(point.takenAt) })}
    >
      <div className="flex flex-col gap-3 p-4 text-sm">
        <h2 className="text-base font-medium">
          {t('restore.downloadTitle', { date: when(point.takenAt) })}
        </h2>
        <Notice>
          <span>
            {t('restore.sensitive')}{' '}
            <span className="font-medium">{t('restore.sensitiveWhat')}</span>{' '}
            {t('restore.sensitiveKeep')}
          </span>
        </Notice>
        <p>{t('restore.downloadWhat', { size: size(point.bytes) })}</p>
        {action.error ? (
          <p className="text-destructive" role="alert">
            {action.error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button type="button" size="sm" disabled={action.busy} onClick={() => void download()}>
            <Archive aria-hidden className="size-4" />
            {t('restore.download')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function UploadDialog({ freeText, onClose }: { freeText: string | null; onClose: () => void }) {
  const { t } = useTranslation('admin');
  const action = useOperationAction();
  const input = useRef<HTMLInputElement>(null);
  const send = async (file: File | undefined) => {
    if (!file) return;
    const result = await action.act('restore-points.upload', {}, { file });
    if (result) onClose();
  };
  return (
    <Modal open onClose={onClose} className="w-full max-w-xl" aria-label={t('restore.uploadTitle')}>
      <div className="flex flex-col gap-3 p-4 text-sm">
        <h2 className="text-base font-medium">{t('restore.uploadTitle')}</h2>
        <p>{t('restore.uploadWhat')}</p>
        <ul className="text-muted-foreground list-disc pl-5 text-xs">
          <li>{t('restore.uploadOther')}</li>
          <li>
            {freeText
              ? t('restore.uploadRoom', { free: freeText })
              : t('restore.uploadRoomUnknown')}
          </li>
          <li>{t('restore.uploadLarge')}</li>
        </ul>
        <input
          ref={input}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          aria-label={t('restore.choose')}
          onChange={(e) => {
            void send(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={action.busy}
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden className="size-4" />
            {action.busy ? t('restore.uploading') : t('restore.choose')}
          </Button>
          <span className="text-muted-foreground text-xs">.zip</span>
        </div>
        {action.error ? (
          <p className="text-destructive flex items-start gap-2" role="alert">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {action.error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            {t('common:close')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
