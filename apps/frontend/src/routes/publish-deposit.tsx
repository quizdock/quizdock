import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatBytes } from '@/lib/format';
import {
  getMeControllerGetPreferencesQueryKey,
  useMeControllerGetPreferences,
  useMeControllerUpdatePreferences,
} from '../api/generated/me/me';
import { PublishWindow } from './publish-dialog';

/** The file a publication handed over. */
export interface StoreFile {
  name: string;
  size: number;
}

const NEW_COLLECTION =
  'https://github.com/new?template_name=quizdock-store-collection&template_owner=quizdock&name=quizdock-store-collection';
const REGISTER = 'https://github.com/quizdock/quizdock-store/issues/new?template=register.yml';

/** An address someone pasted, as it is kept; null when it is not one. */
function addressOf(text: string): string | null {
  try {
    const url = new URL(text.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return `${url.origin}${url.pathname}`.replace(/(\.git)?\/*$/, '');
  } catch {
    return null;
  }
}

/** The host's collection, kept in their preferences: asked once. */
function useCollection() {
  const queryClient = useQueryClient();
  const { data } = useMeControllerGetPreferences({ query: { retry: false } });
  const update = useMeControllerUpdatePreferences();
  return {
    address: data?.data?.storeCollection ?? null,
    keep: (storeCollection: string) =>
      update.mutate(
        { data: { storeCollection } },
        {
          onSuccess: () =>
            void queryClient.invalidateQueries({
              queryKey: getMeControllerGetPreferencesQueryKey(),
            }),
        },
      ),
  };
}

/** The last step on the community store, its author's own: their file goes in their collection. */
export function DepositDialog({
  file,
  selectionQuizzes,
  onClose,
}: {
  file: StoreFile | null;
  /** The file is a selection's: the titles of its author's own quizzes, deposited beside it. */
  selectionQuizzes?: string[];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation('editor');
  // As it was when the window opened: giving one's address does not take the first steps away.
  const { address } = useCollection();
  const beside = selectionQuizzes ?? [];
  return (
    <PublishWindow
      title={t(selectionQuizzes ? 'publish.deposit.selectionTitle' : 'publish.deposit.title')}
      intro={t('publish.deposit.intro')}
      onClose={onClose}
      actions={
        <Button type="button" onClick={onClose}>
          {t('publish.done')}
        </Button>
      }
    >
      <ol className="flex flex-col gap-4">
        <Step n={1} title={t('publish.deposit.file')}>
          {file
            ? t('publish.deposit.unzip', {
                file: file.name,
                size: formatBytes(file.size, i18n.language),
              })
            : null}
        </Step>
        <Step n={2} title={t('publish.deposit.drop')}>
          {t(selectionQuizzes ? 'publish.deposit.selectionDrop' : 'publish.deposit.dropHelp')}
          {address ? null : <> {t('publish.deposit.create')}</>}
          <CollectionLinks create folder={selectionQuizzes ? 'selections' : 'quizzes'} />
        </Step>
        {beside.length > 0 ? (
          <Step n={3} title={t('publish.deposit.beside')}>
            {t('publish.deposit.besideHelp')}
            <ul className="mt-1 list-disc pl-5">
              {beside.map((title, i) => (
                <li key={i}>{title}</li>
              ))}
            </ul>
          </Step>
        ) : null}
        <Step n={beside.length > 0 ? 4 : 3} title={t('publish.deposit.online')}>
          {t('publish.deposit.onlineHelp')}
          <div className="mt-2">
            <OutLink href={REGISTER}>{t('publish.deposit.register')}</OutLink>
          </div>
        </Step>
      </ol>
    </PublishWindow>
  );
}

/** Taking a quiz off the community store: its folder leaves the collection, by hand. */
export function RemoveDialog({
  slug,
  selection = false,
  onClose,
}: {
  slug: string;
  /** The folder of a selection, not of a quiz. */
  selection?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation('editor');
  return (
    <PublishWindow
      title={t(selection ? 'publish.remove.selectionTitle' : 'publish.remove.title')}
      intro={t('publish.remove.intro')}
      onClose={onClose}
      actions={
        <Button type="button" onClick={onClose}>
          {t('publish.done')}
        </Button>
      }
    >
      <ol className="flex flex-col gap-4">
        <Step n={1} title={t('publish.remove.open')}>
          <CollectionLinks folder={selection ? 'selections' : 'quizzes'} />
        </Step>
        <Step
          n={2}
          title={t(selection ? 'publish.remove.selectionDelete' : 'publish.remove.delete', {
            folder: slug,
          })}
        />
        <Step n={3} title={t('publish.remove.gone')}>
          {t('publish.remove.copies')}
        </Step>
      </ol>
    </PublishWindow>
  );
}

function Step({ n, title, children }: { n: number; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="bg-muted flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {children ? <div className="text-muted-foreground text-sm">{children}</div> : null}
      </div>
    </li>
  );
}

function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
    >
      <ExternalLink className="size-4" aria-hidden />
      {children}
    </a>
  );
}

/** The way to one's collection: its address, given once, then a link. */
function CollectionLinks({
  create = false,
  folder = 'quizzes',
}: {
  create?: boolean;
  /** The one of the collection the file goes in. */
  folder?: 'quizzes' | 'selections';
}) {
  const { t } = useTranslation('editor');
  const id = useId();
  const { address, keep } = useCollection();
  const [text, setText] = useState(address ?? '');
  useEffect(() => setText(address ?? ''), [address]);
  const [wrong, setWrong] = useState(false);
  const save = () => {
    const next = addressOf(text);
    setWrong(text.trim() !== '' && !next);
    if (next && next !== address) keep(next);
  };
  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {address ? (
          <OutLink
            href={
              /^https:\/\/github\.com\//.test(address) ? `${address}/tree/HEAD/${folder}` : address
            }
          >
            {t('publish.deposit.open')}
          </OutLink>
        ) : create ? (
          <OutLink href={NEW_COLLECTION}>{t('publish.deposit.createButton')}</OutLink>
        ) : null}
      </div>
      <label htmlFor={id}>{t('publish.deposit.address')}</label>
      <Input
        id={id}
        type="url"
        inputMode="url"
        spellCheck={false}
        maxLength={300}
        className="text-foreground"
        placeholder="https://github.com/…/quizdock-store-collection"
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${id}-error` : undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setWrong(false);
        }}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      {wrong ? (
        <p id={`${id}-error`} className="text-destructive">
          {t('publish.deposit.addressWrong')}
        </p>
      ) : null}
    </div>
  );
}
